const api = require("../../utils/api");
const config = require("../../config");
const files = require("../../utils/files");
Page({
  data: {
    items: [],
    content: "",
    role: "student",
    mode: "",
    busy: false,
    loading: false,
    error: "",
    deleted: false,
    loggedOut: false,
    accountNotice: "",
    experience: false,
    allowConnection: !!config.demo,
  },
  onShow() {
    this.setData({ items: [], role: "student", mode: "", experience: typeof api.isExperience === "function" && api.isExperience() });
    return this.load();
  },
  async load() {
    if (this.data.deleted || this.data.loggedOut) return;
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    this.setData({ loading: true, error: "" });
    try {
      const [m, u] = await Promise.all([
        api.request("/api/memories"),
        api.request("/api/me"),
      ]);
      if (revision === this.loadRevision) this.setData({ items: m, role: u.role, mode: u.mode });
    } catch (e) {
      if (revision === this.loadRevision) this.setData({ items: [], role: "student", error: e.message });
    } finally {
      if (revision === this.loadRevision) this.setData({ loading: false });
    }
  },
  input(e) {
    if (this.data.busy) return;
    this.setData({ content: e.detail.value });
  },
  async save() {
    if (this.data.busy || this.data.loading || this.data.deleted || this.data.loggedOut || this.data.error) return;
    const content = this.data.content.trim();
    if (!content) { api.error({message:"请先填写要保存的偏好。"}); return; }
    this.setData({ busy: true });
    try {
      if (!(await api.confirm("保存这条偏好供今后的事务问答使用？可随时删除，请勿填写身份证或银行卡等敏感信息。"))) return;
      await api.request("/api/memories", "POST", {
        content,
        confirmed: true,
      });
      this.setData({ content: "" });
      await this.load();
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  async remove(e) {
    if (this.data.busy || this.data.loading || this.data.deleted || this.data.loggedOut || this.data.error) return;
    this.setData({ busy: true });
    try {
      if (!(await api.confirm("删除这条长期偏好？"))) return;
      await api.request(
        "/api/memories/" + e.currentTarget.dataset.id,
        "DELETE",
      );
      await this.load();
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  admin() {
    wx.navigateTo({ url: "/pages/admin/index" });
  },
  connection() {
    wx.navigateTo({ url: "/pages/connection/index" });
  },
  privacy() {
    if (typeof wx.openPrivacyContract !== "function") {
      api.error({message:"当前微信版本不支持打开隐私保护指引，请升级微信后重试。"});
      return;
    }
    wx.openPrivacyContract({ fail: () => api.error({message:"暂时无法打开微信平台隐私保护指引，可先阅读数据处理说明；后台正式指引仍待核对。"}) });
  },
  dataPolicy() { wx.navigateTo({url: "/pages/privacy/index"}); },
  async exportData() {
    if (this.data.busy || this.data.loading || this.data.deleted || this.data.loggedOut || this.data.error) return;
    this.setData({ busy: true });
    try {
      if (!(await api.confirm("将导出本人通知原文、事务、任务和偏好等数据。文件可能含个人信息，请妥善保存并谨慎分享。"))) return;
      await files.exportArtifact(await api.request("/api/account/export"));
    } catch (e) { api.error(e); }
    finally { this.setData({ busy: false }); }
  },
  async deleteAccount() {
    if (this.data.busy || this.data.loading || this.data.deleted || this.data.loggedOut || this.data.error) return;
    if (typeof api.isExperience === "function" && api.isExperience()) {
      api.error({ message: "请先从首页退出嘉宾体验，再管理本人账号。" });
      return;
    }
    const accountToken = wx.getStorageSync("zhibanToken");
    if (!accountToken) { api.error({message: "当前没有有效登录身份，请先返回首页核对；未发起注销。"}); return; }
    this.setData({ busy: true, accountNotice: "" });
    try {
      if (!(await api.confirm("注销将删除当前账号的通知、事务、方案、任务、消息、偏好和操作记录，并撤销全部登录会话，无法在小程序中恢复。请先导出需要的数据。", {title: "注销前说明", confirmText: "下一步", cancelText: "保留账号"}))) {
        this.setData({accountNotice: "已取消第一步，本次未发送注销请求。"}); return;
      }
      if (!(await api.confirm("再次确认：删除当前知办账号及在线数据？已导出文件、历史备份和第三方副本不会随此操作自动清除；备份及第三方处理规则仍待运营者落实。", {title: "最终确认注销", confirmText: "确认注销", cancelText: "保留账号"}))) {
        this.setData({accountNotice: "已取消最终确认，本次未发送注销请求。"}); return;
      }
      if (wx.getStorageSync("zhibanToken") !== accountToken) throw {message: "登录身份已变化，未发起注销。请刷新核对当前账号。"};
      this.setData({accountNotice: "正在提交注销，请等待明确结果。"});
      const result = await api.request("/api/account", "DELETE", { confirmed: true, confirmation: "DELETE_MY_ACCOUNT" });
      if (!result || result.account_deleted !== true) throw {message: "未能确认注销结果，请先核对账号状态，避免重复提交。"};
      this.loadRevision = (this.loadRevision || 0) + 1;
      wx.removeStorageSync("zhibanToken");
      wx.removeStorageSync("zhibanExperience");
      getApp().globalData.selectedAffair = "";
      this.setData({ items: [], content: "", role: "student", mode: "", deleted: true, error: "" });
    } catch (e) { this.setData({accountNotice: e.message || "注销结果未确认，请先核对状态。"}); api.error(e); }
    finally { this.setData({ busy: false }); }
  },
  returnHome() {
    wx.reLaunch({ url: "/pages/home/index" });
  },
  async logout() {
    if (this.data.busy || this.data.loading || this.data.deleted || this.data.loggedOut) return;
    if (typeof api.isExperience === "function" && api.isExperience()) {
      api.error({message: "请从首页退出嘉宾体验，返回原账户后再管理登录。"}); return;
    }
    this.setData({ busy: true });
    try {
      const message = config.demo ? "退出后演示账号无法恢复，请先保存需要的材料。" : "确认退出当前登录？事务仍保存在当前微信账号下，重新登录后可继续查看。";
      if (!(await api.confirm(message))) return;
      const result = await api.request("/api/logout", "POST");
      if (!result || result.ok !== true) throw {message: "未能确认退出结果，请先核对状态后重试。"};
      wx.removeStorageSync("zhibanToken");
      getApp().globalData.selectedAffair = "";
      this.loadRevision = (this.loadRevision || 0) + 1;
      this.setData({items: [], content: "", role: "student", mode: "", loggedOut: true, error: ""});
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
});
