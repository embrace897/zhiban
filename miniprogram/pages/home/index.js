const api = require("../../utils/api");
const config = require("../../config");
const connection = require("../../utils/connection");
const dates = require("../../utils/dates");
Page({
  data: {
    affairs: [],
    pending: 0,
    total: 0,
    error: "",
    allowConnection: !!config.demo,
    experience: false,
    busyExperience: false,
    guideOpen: false,
    nextTask: null,
    loading: true,
  },
  onShow() {
    return this.load();
  },
  async load() {
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    const experience = api.isExperience();
    const token = wx.getStorageSync("zhibanToken");
    const origin = JSON.stringify(connection.current());
    const current = () => revision === this.loadRevision && experience === api.isExperience() && origin === JSON.stringify(connection.current()) &&
      (!token || token === wx.getStorageSync("zhibanToken"));
    const identity = JSON.stringify([token, origin, experience]);
    if (this.loadedIdentity && identity !== this.loadedIdentity)
      this.setData({affairs: [], total: 0, pending: 0, nextTask: null, guideOpen: false});
    this.setData({ experience, loading: true, error: "" });
    try {
      const [a, t] = await Promise.all([
        api.request("/api/affairs"),
        api.request("/api/tasks"),
      ]);
      if (!current()) return;
      this.loadedIdentity = JSON.stringify([wx.getStorageSync("zhibanToken"), origin, experience]);
      this.setData({
        affairs: a.slice(0, 3),
        pending: t.filter((x) => !x.done).length,
        total: a.length,
        nextTask: dates.decorate(t).find(task => !task.done) || null,
        error: "",
      });
    } catch (e) {
      if (!current()) return;
      this.setData({ error: e.message });
    } finally { if (revision === this.loadRevision) this.setData({loading: false}); }
  },
  async startExperience() {
    if (this.data.busyExperience) return;
    this.setData({ busyExperience: true });
    try {
      if (!(await api.confirm("将使用独立的虚构体验身份，不显示你的原账户事务。退出体验后可返回原账户；不会向校外提交。"))) return;
      await api.beginExperience();
      this.setData({ experience: true, affairs: [], total: 0, pending: 0, nextTask: null });
      wx.navigateTo({ url: "/pages/capture/index?experience=1" });
    } catch (e) { api.error(e); }
    finally { this.setData({ busyExperience: false }); }
  },
  async stopExperience() {
    if (this.data.busyExperience) return;
    this.setData({ busyExperience: true });
    try {
      const result = await api.endExperience();
      this.setData({ affairs: [], total: 0, pending: 0, nextTask: null, experience: false });
      await this.load();
      wx.showToast({ title: "已返回原账户", icon: "none" });
      if (result && !result.revoked) api.error({message:"已返回原账户；网络异常，体验会话未能立即注销，将按短期有效期自动失效。"});
    } catch (e) { api.error(e); }
    finally { this.setData({ busyExperience: false }); }
  },
  capture() {
    wx.navigateTo({ url: "/pages/capture/index" });
  },
  dataPolicy() { wx.navigateTo({url: "/pages/privacy/index"}); },
  all() {
    wx.switchTab({ url: "/pages/affairs/index" });
  },
  tasks() { wx.switchTab({url: "/pages/tasks/index"}); },
  guide() { this.setData({guideOpen: !this.data.guideOpen}); },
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
