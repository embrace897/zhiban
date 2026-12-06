const api = require("../../utils/api");
const config = require("../../config");
Page({
  data: {
    items: [],
    content: "",
    role: "student",
    mode: "",
    busy: false,
    allowConnection: !!config.demo,
  },
  onShow() {
    this.load();
  },
  async load() {
    try {
      const [m, u] = await Promise.all([
        api.request("/api/memories"),
        api.request("/api/me"),
      ]);
      this.setData({ items: m, role: u.role, mode: u.mode });
    } catch (e) {
      api.error(e);
    }
  },
  input(e) {
    this.setData({ content: e.detail.value });
  },
  async save() {
    if (
      this.data.busy ||
      !(await api.confirm(
        "保存这条偏好供今后的事务问答使用？可随时删除，请勿填写身份证或银行卡等敏感信息。",
      ))
    )
      return;
    this.setData({ busy: true });
    try {
      await api.request("/api/memories", "POST", {
        content: this.data.content,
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
    if (!(await api.confirm("删除这条长期偏好？"))) return;
    try {
      await api.request(
        "/api/memories/" + e.currentTarget.dataset.id,
        "DELETE",
      );
      await this.load();
    } catch (e) {
      api.error(e);
    }
  },
  admin() {
    wx.navigateTo({ url: "/pages/admin/index" });
  },
  connection() {
    wx.navigateTo({ url: "/pages/connection/index" });
  },
  async logout() {
    if (!(await api.confirm("退出后演示账号无法恢复，请先保存需要的材料。")))
      return;
    try {
      await api.request("/api/logout", "POST");
      wx.removeStorageSync("zhibanToken");
      await this.load();
    } catch (e) {
      api.error(e);
    }
  },
});
