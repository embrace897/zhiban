const api = require("../../utils/api");
Page({
  data: { items: [], visibleItems: [], unread: 0, filter: "all", loading: false, error: "", readingId: "" },
  onShow() {
    this.setData({ items: [], visibleItems: [], unread: 0 });
    return this.load();
  },
  async load() {
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    this.setData({ loading: true, error: "" });
    try {
      const items = await api.request("/api/messages");
      if (revision !== this.loadRevision) return;
      this.setData({ items });
      this.applyFilter();
    } catch (e) {
      if (revision === this.loadRevision) this.setData({ items: [], visibleItems: [], unread: 0, error: e.message });
    } finally {
      if (revision === this.loadRevision) this.setData({ loading: false });
    }
  },
  applyFilter() {
    this.setData({
      unread: this.data.items.filter(item => !item.is_read).length,
      visibleItems: this.data.items.filter(item => this.data.filter !== "unread" || !item.is_read),
    });
  },
  filter(e) {
    const filter = e.currentTarget.dataset.filter;
    if (!["all", "unread"].includes(filter)) return;
    this.setData({ filter });
    this.applyFilter();
  },
  async read(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.data.items.find(item => item.id === id);
    if (this.data.loading || this.data.readingId || !item || item.is_read) return;
    const revision = this.loadRevision;
    this.setData({ readingId: id });
    try {
      await api.request("/api/messages/" + id, "PATCH");
      if (revision !== this.loadRevision) return;
      this.setData({ items: this.data.items.map(item => item.id === id ? { ...item, is_read: 1 } : item) });
      this.applyFilter();
    } catch (e) {
      if (revision === this.loadRevision) api.error(e);
    } finally {
      this.setData({ readingId: "" });
    }
  },
});
