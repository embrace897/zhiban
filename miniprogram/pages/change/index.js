const api = require("../../utils/api");
Page({
  data: {
    source: "",
    deadline: "",
    location: "",
    materialsText: "",
    busy: false,
  },
  async onLoad(o) {
    this.id = o.id;
    try {
      const a = await api.request("/api/affairs/" + this.id);
      this.setData({
        deadline: a.deadline,
        location: a.location,
        materialsText: a.materials.join("、"),
      });
    } catch (e) {
      api.error(e);
    }
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  async preview() {
    if (
      this.data.busy ||
      !(await api.confirm(
        "已对照补充通知，核对新截止时间、地点和完整材料清单？",
      ))
    )
      return;
    this.setData({ busy: true });
    try {
      const p = await api.request(
        "/api/affairs/" + this.id + "/changes",
        "POST",
        {
          reviewed: true,
          source: this.data.source,
          deadline: this.data.deadline,
          location: this.data.location,
          materials: this.data.materialsText
            .split(/[、，,;；\n]/)
            .map((s) => s.trim())
            .filter(Boolean),
        },
      );
      wx.navigateTo({ url: "/pages/plan/index?id=" + p.id });
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
});
