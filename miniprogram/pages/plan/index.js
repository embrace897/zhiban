const api = require("../../utils/api");
const files = require("../../utils/files");
Page({
  data: {
    plan: null,
    result: null,
    busy: false,
    edits: {},
    dirty: false,
    stale: false,
  },
  async onLoad(o) {
    try {
      const p = await api.request("/api/plans/" + o.id);
      this.setData({ plan: p, result: p.result || null, stale: !!p.stale });
    } catch (e) {
      if (e.status === 409) this.setData({ stale: true });
      api.error(e);
    }
  },
  async execute() {
    if (this.data.busy || this.data.stale || !this.data.plan) return;
    if (this.data.dirty) {
      api.error({ message: "任务日期有未保存修改，请先保存日期再确认执行。" });
      return;
    }
    this.setData({ busy: true });
    try {
      if (!(await api.confirm("确认按页面所示方案创建或调整平台任务，并生成材料提纲？不会代你向校外提交。"))) return;
      const p = this.data.plan;
      const r = await api.request("/api/plans/" + p.id + "/execute", "POST", {
        confirmed: true,
        digest: p.digest,
      });
      this.setData({ result: r });
    } catch (e) {
      if (e.status === 409) this.setData({ stale: true });
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  editDate(e) {
    if (this.data.busy || this.data.stale || this.data.result || !this.data.plan) return;
    const key = e.currentTarget.dataset.key;
    const edits = { ...this.data.edits, [key]: e.detail.value };
    const plan = {
      ...this.data.plan,
      payload: {
        ...this.data.plan.payload,
        actions: this.data.plan.payload.actions.map((a) =>
          a.key === key ? { ...a, due: e.detail.value } : a,
        ),
      },
    };
    this.setData({ plan, edits, dirty: true });
  },
  async saveDates() {
    if (this.data.busy || !this.data.dirty) return;
    this.setData({ busy: true });
    try {
      const p = this.data.plan;
      const updated = await api.request("/api/plans/" + p.id, "PATCH", {
        digest: p.digest,
        dates: this.data.edits,
      });
      this.setData({ plan: updated, edits: {}, dirty: false });
      wx.showToast({ title: "日期已保存，待确认", icon: "none" });
    } catch (e) {
      if (e.status === 409) this.setData({ stale: true });
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  regenerate() {
    wx.redirectTo({
      url: "/pages/detail/index?id=" + this.data.plan.payload.affair_id,
    });
  },
  async export() {
    try {
      await files.exportArtifact(this.data.result.artifact);
    } catch (e) {
      api.error(e);
    }
  },
  tasks() {
    wx.switchTab({ url: "/pages/tasks/index" });
  },
});
