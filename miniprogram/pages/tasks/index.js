const api = require("../../utils/api");
const dates = require("../../utils/dates");
Page({
  data: { items: [], visibleItems: [], filter: "all", pending: 0, completed: 0, error: "", loading: false },
  onShow() {
    this.setData({ items: [], visibleItems: [], pending: 0, completed: 0 });
    return this.load();
  },
  async load() {
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    this.setData({ loading: true });
    try {
      const items = dates.decorate(await api.request("/api/tasks"));
      if (revision !== this.loadRevision) return;
      this.setData({ items, error: "", pending: items.filter(t => !t.done).length, completed: items.filter(t => t.done).length });
      this.applyFilter();
    } catch (e) {
      if (revision !== this.loadRevision) return;
      this.setData({ error: e.message });
    } finally { if (revision === this.loadRevision) this.setData({ loading: false }); }
  },
  applyFilter() {
    this.setData({ visibleItems: this.data.items.filter(t => this.data.filter === "pending" ? !t.done : this.data.filter === "done" ? !!t.done : true) });
  },
  filter(e) {
    const value = e.currentTarget.dataset.filter;
    if (!["all", "pending", "done"].includes(value)) return;
    this.setData({ filter: value });
    this.applyFilter();
  },
  affairs() {
    wx.switchTab({ url: "/pages/affairs/index" });
  },
  async toggle(e) {
    if (this.busy) return;
    this.busy = true;
    try {
      const t = this.data.items.find(
        (x) => x.id === e.currentTarget.dataset.id,
      );
      if (!t) return;
      await api.request("/api/tasks/" + t.id, "PATCH", { done: !t.done });
      await this.load();
    } catch (e) {
      api.error(e);
    } finally {
      this.busy = false;
    }
  },
});
