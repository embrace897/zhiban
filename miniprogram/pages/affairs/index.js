const api = require("../../utils/api");
Page({
  data: { items: [], error: "" },
  onShow() {
    this.load();
  },
  async load() {
    try {
      this.setData({ items: await api.request("/api/affairs"), error: "" });
    } catch (e) {
      this.setData({ error: e.message });
    }
  },
  open(e) {
    wx.navigateTo({
      url: "/pages/detail/index?id=" + e.currentTarget.dataset.id,
    });
  },
  capture() {
    wx.navigateTo({ url: "/pages/capture/index" });
  },
});
