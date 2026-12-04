const api = require("../../utils/api");
Page({
  data: {
    source: "",
    title: "",
    deadline: "",
    location: "",
    materialsText: "",
    parsed: false,
    busy: false,
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  sample() {
    this.setData({
      source:
        "校园创新竞赛报名通知（演示）\n截止时间：2026-12-20 18:00\n提交平台：学院教学平台\n材料：报名表、项目说明书\n请参赛学生核对参赛资格后自行提交。",
      parsed: false,
    });
  },
  async parse() {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      const p = await api.request("/api/parse", "POST", {
        source: this.data.source,
      });
      this.setData({
        ...p,
        materialsText: p.materials.join("、"),
        parsed: true,
      });
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  async save() {
    if (
      this.data.busy ||
      !(await api.confirm(
        "我已核对原文中的标题、截止时间、地点和全部材料；未识别内容已补全。",
      ))
    )
      return;
    this.setData({ busy: true });
    try {
      const a = await api.request("/api/affairs", "POST", {
        source: this.data.source,
        title: this.data.title,
        deadline: this.data.deadline,
        location: this.data.location,
        materials: this.data.materialsText
          .split(/[、，,;；\n]/)
          .map((x) => x.trim())
          .filter(Boolean),
        reviewed: true,
      });
      wx.redirectTo({ url: "/pages/detail/index?id=" + a.id });
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
});
