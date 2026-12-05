const api = require("../../utils/api");
const dates = require("../../utils/dates");
Page({
  data: { items: [], error: "" },
  onShow() {
    this.load();
  },
  async load() {
    try {
      this.setData({
        items: dates.decorate(await api.request("/api/tasks")),
        error: "",
      });
    } catch (e) {
      this.setData({ error: e.message });
    }
  },
  async toggle(e) {
    if (this.busy) return;
    this.busy = true;
    try {
      const t = this.data.items.find(
        (x) => x.id === e.currentTarget.dataset.id,
      );
      await api.request("/api/tasks/" + t.id, "PATCH", { done: !t.done });
      await this.load();
    } catch (e) {
      api.error(e);
    } finally {
      this.busy = false;
    }
  },
});
