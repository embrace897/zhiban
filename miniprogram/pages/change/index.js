const api = require("../../utils/api");
const demo = require("../../utils/demo");
const review = require("../../utils/review");
Page({
  data: {
    source: "",
    deadline: "",
    location: "",
    materialsText: "",
    busy: false,
    canSample: false,
    loading: true,
    error: "",
  },
  async onLoad(o) {
    this.id = o.id;
    return this.load();
  },
  async load() {
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    this.setData({ loading: true, error: "" });
    try {
      const a = await api.request("/api/affairs/" + this.id);
      if (revision !== this.loadRevision) return;
      this.affair = a;
      this.setData({
        deadline: a.deadline,
        location: a.location,
        materialsText: a.materials.join("、"),
        canSample: api.isExperience() && a.title.includes("虚构体验"),
      });
    } catch (e) {
      if (revision === this.loadRevision) this.setData({ error: e.message });
    } finally {
      if (revision === this.loadRevision) this.setData({ loading: false });
    }
  },
  sampleChange() {
    if (!this.data.canSample || !this.affair || this.data.busy) return;
    this.setData(demo.change(this.affair));
  },
  input(e) {
    if (this.data.busy || this.data.loading || this.data.error) return;
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  async preview() {
    if (this.data.busy || this.data.loading || this.data.error || !this.affair) return;
    const problem = review.validate(this.data);
    if (problem) { api.error({ message: problem }); return; }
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
