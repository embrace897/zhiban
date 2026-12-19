const api = require("../../utils/api");
const files = require("../../utils/files");
Page({
  data: { a: null, busy: false, loading: false, error: "" },
  onLoad(o) {
    this.id = o.id;
  },
  onShow() {
    return this.load();
  },
  async load() {
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    this.setData({ a: null, loading: true, error: "" });
    try {
      const a = await api.request("/api/affairs/" + this.id);
      if (revision === this.loadRevision) this.setData({ a });
    } catch (e) {
      if (revision === this.loadRevision) this.setData({ error: e.message });
    } finally {
      if (revision === this.loadRevision) this.setData({ loading: false });
    }
  },
  tasks() {
    wx.switchTab({ url: "/pages/tasks/index" });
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
    if (this.data.busy || this.data.loading || !this.data.a || this.data.a.status !== "active") return;
    this.setData({ busy: true });
    try {
      if (!(await api.confirm("确认本人已经完成准备或提交？平台办结不代表外部审批通过。"))) return;
      await api.request("/api/affairs/" + this.id + "/complete", "POST", {
        confirmed: true,
      });
      await this.load();
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
});
