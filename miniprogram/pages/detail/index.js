const api = require("../../utils/api");
const files = require("../../utils/files");
Page({
  data: { a: null, busy: false },
  onLoad(o) {
    this.id = o.id;
  },
  onShow() {
    this.load();
  },
  async load() {
    try {
      this.setData({ a: await api.request("/api/affairs/" + this.id) });
    } catch (e) {
      api.error(e);
    }
  },
  ask() {
    getApp().globalData.selectedAffair = this.id;
    wx.switchTab({ url: "/pages/assistant/index" });
  },
  async plan() {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      const p = await api.request("/api/affairs/" + this.id + "/plans", "POST");
      wx.navigateTo({ url: "/pages/plan/index?id=" + p.id });
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  change() {
    wx.navigateTo({ url: "/pages/change/index?id=" + this.id });
  },
  history(e) {
    wx.navigateTo({
      url: "/pages/plan/index?id=" + e.currentTarget.dataset.id,
    });
  },
  async calendar() {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      const artifact = await api.request(
        "/api/affairs/" + this.id + "/calendar",
      );
      await files.exportArtifact(artifact);
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  async complete() {
    if (
      !(await api.confirm(
        "确认本人已经完成准备或提交？平台办结不代表外部审批通过。",
      ))
    )
      return;
    try {
      await api.request("/api/affairs/" + this.id + "/complete", "POST", {
        confirmed: true,
      });
      await this.load();
    } catch (e) {
      api.error(e);
    }
  },
});
