const api = require("../../utils/api");
const connection = require("../../utils/connection");
Page({
  data: { baseUrl: "", key: "", busy: false, status: "" },
  onLoad() {
    const endpoint = connection.current();
    this.setData({ baseUrl: endpoint.baseUrl, key: endpoint.key });
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  async save() {
    if (this.data.busy) return;
    this.setData({ busy: true, status: "" });
    try {
      connection.save(this.data.baseUrl, this.data.key);
      await api.request("/api/me");
      this.setData({ status: "已连通电脑隔离演示服务。只使用虚构测试资料。" });
    } catch (e) {
      this.setData({ status: e.message || "连接失败" });
    } finally {
      this.setData({ busy: false });
    }
  },
  home() {
    wx.reLaunch({ url: "/pages/home/index" });
  },
  reset() {
    connection.reset();
    this.setData({
      baseUrl: connection.current().baseUrl,
      key: "",
      status: "已恢复电脑本机默认连接。",
    });
  },
});
