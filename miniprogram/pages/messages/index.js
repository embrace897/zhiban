const api = require("../../utils/api");
Page({
  data: { items: [] },
  onShow() {
    this.load();
  },
  async load() {
    try {
      this.setData({ items: await api.request("/api/messages") });
    } catch (e) {
      api.error(e);
    }
  },
  async read(e) {
    try {
      await api.request("/api/messages/" + e.currentTarget.dataset.id, "PATCH");
      await this.load();
    } catch (e) {
      api.error(e);
    }
  },
});
