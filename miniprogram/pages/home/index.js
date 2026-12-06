const api = require("../../utils/api");
const config = require("../../config");
Page({
  data: {
    affairs: [],
    pending: 0,
    total: 0,
    error: "",
    allowConnection: !!config.demo,
  },
  onShow() {
    this.load();
  },
  async load() {
    try {
      const [a, t] = await Promise.all([
        api.request("/api/affairs"),
        api.request("/api/tasks"),
      ]);
      this.setData({
        affairs: a.slice(0, 3),
        pending: t.filter((x) => !x.done).length,
        total: a.length,
        error: "",
      });
    } catch (e) {
      this.setData({ error: e.message });
    }
  },
  capture() {
    wx.navigateTo({ url: "/pages/capture/index" });
  },
  all() {
    wx.switchTab({ url: "/pages/affairs/index" });
  },
  detail(e) {
    wx.navigateTo({
      url: "/pages/detail/index?id=" + e.currentTarget.dataset.id,
    });
  },
  messages() {
    wx.navigateTo({ url: "/pages/messages/index" });
  },
  connection() {
    wx.navigateTo({ url: "/pages/connection/index" });
  },
});
