const api = require("../../utils/api");
const demo = require("../../utils/demo");
Page({
  data: {
    source: "",
    deadline: "",
    location: "",
    materialsText: "",
    busy: false,
    canSample: false,
  },
  async onLoad(o) {
    this.id = o.id;
    try {
      const a = await api.request("/api/affairs/" + this.id);
      this.affair = a;
      this.setData({
        deadline: a.deadline,
        location: a.location,
        materialsText: a.materials.join("、"),
        canSample: api.isExperience() && a.title.includes("虚构体验"),
      });
    } catch (e) {
      api.error(e);
    }
  },
  sampleChange() {
    if (!this.data.canSample || !this.affair || this.data.busy) return;
    this.setData(demo.change(this.affair));
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  async preview() {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      if (!(await api.confirm("已对照补充通知，核对新截止时间、地点和完整材料清单？"))) return;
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
