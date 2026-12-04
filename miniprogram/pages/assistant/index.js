const api = require("../../utils/api");
Page({
  data: { affairs: [], index: 0, question: "", reply: null, busy: false },
  async onShow() {
    try {
      const a = await api.request("/api/affairs");
      const selected = getApp().globalData.selectedAffair;
      const i = Math.max(
        0,
        a.findIndex((x) => x.id === selected),
      );
      this.setData({ affairs: a, index: i, reply: null });
    } catch (e) {
      api.error(e);
    }
  },
  choose(e) {
    this.setData({ index: Number(e.detail.value), reply: null });
  },
  input(e) {
    this.setData({ question: e.detail.value });
  },
  async send() {
    if (this.data.busy || !this.data.affairs.length) return;
    this.setData({ busy: true });
    try {
      const a = this.data.affairs[this.data.index];
      this.setData({
        reply: await api.request("/api/affairs/" + a.id + "/ask", "POST", {
          question: this.data.question,
        }),
      });
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  detail() {
    if (this.data.affairs.length)
      wx.navigateTo({
        url: "/pages/detail/index?id=" + this.data.affairs[this.data.index].id,
      });
  },
  copy(e) {
    wx.setClipboardData({ data: e.currentTarget.dataset.url });
  },
});
