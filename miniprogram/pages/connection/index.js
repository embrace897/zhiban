const api = require("../../utils/api");
const connection = require("../../utils/connection");
const diagnostics = require("../../utils/privacyDiagnostics");
Page({
  data: { baseUrl: "", key: "", busy: false, status: "", canRestore: false, diagnostic: "", networkType: "" },
  onLoad() {
    const endpoint = connection.current();
    this.setData({ baseUrl: endpoint.baseUrl, key: endpoint.key, canRestore: connection.hasTemporaryBackup() });
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  async save() {
    return this.connect(false);
  },
  async temporary() {
    return this.connect(true);
  },
  async connect(temporary) {
    if (this.data.busy) return;
    this.setData({ busy: true, status: "", diagnostic: "" });
    try {
      if (temporary) connection.saveTemporary(this.data.baseUrl, this.data.key);
      else connection.save(this.data.baseUrl, this.data.key);
      this.setData({canRestore: connection.hasTemporaryBackup()});
      const result = await api.request("/api/me");
      const until = result.demo_expires_at
        ? "有效期至：" + result.demo_expires_at.replace("T", " ").replace("+08:00", "") + "（北京时间）。"
        : "";
      this.setData({ status: "已连通电脑隔离演示服务。" + until + "只使用虚构测试资料。" });
    } catch (e) {
      this.setData({ status: e.message || "连接失败", diagnostic: e.diagnostic || "" });
    } finally {
      this.setData({ busy: false });
    }
  },
  checkNetwork() {
    if (this.data.busy) return;
    const baseUrl = this.data.baseUrl.trim();
    if (!connection.validBaseUrl(baseUrl)) {
      this.setData({status: "请先填写有效的电脑局域网地址和端口。", diagnostic: ""}); return;
    }
    this.setData({busy: true, status: "正在检查填写地址的健康页，不登录、不改变连接或身份…", diagnostic: "", networkType: ""});
    if (typeof wx.getNetworkType === "function") wx.getNetworkType({success: r => this.setData({networkType: r.networkType || "未知"})});
    wx.request({url: baseUrl + "/health", method: "GET", timeout: 8000,
      success: r => {
        const data = r.data && r.data.data;
        this.setData({status: r.statusCode === 200 && data && data.status === "ok"
          ? "小程序已收到健康页响应。此项只证明连通，尚未登录；再点击“暂存原身份并连接测试”。"
          : "已收到HTTP响应，但健康页格式不符（HTTP " + r.statusCode + "），请核对测试地址。"});
      },
      fail: error => this.setData({status: "小程序未收到健康页，请核对下方微信网络诊断。", diagnostic: diagnostics.describe(error, [this.data.key])}),
      complete: () => this.setData({busy: false}),
    });
  },
  restore() {
    if (this.data.busy) return;
    try {
      connection.restoreTemporary();
      const endpoint = connection.current();
      this.setData({baseUrl: endpoint.baseUrl, key: endpoint.key, canRestore: false, diagnostic: "", networkType: "",
        status: "已恢复暂存的原连接和身份；原业务数据未删除。返回首页后核对，原会话如已过期需重新登录。"});
    } catch (e) { this.setData({status: e.message || "恢复失败，请保留本机数据后重试"}); }
  },
  home() {
    wx.reLaunch({ url: "/pages/home/index" });
  },
  reset() {
    connection.reset();
    this.setData({
      baseUrl: connection.current().baseUrl,
      key: "",
      diagnostic: "", networkType: "",
      status: "已恢复电脑本机默认连接。",
    });
  },
});
