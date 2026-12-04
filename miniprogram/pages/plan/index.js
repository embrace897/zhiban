const api = require("../../utils/api");
Page({
  data: { plan: null, result: null, busy: false },
  async onLoad(o) {
    try {
      const p = await api.request("/api/plans/" + o.id);
      this.setData({ plan: p, result: p.result || null });
    } catch (e) {
      api.error(e);
    }
  },
  async execute() {
    if (this.data.busy || !this.data.plan) return;
    if (
      !(await api.confirm(
        "确认按页面所示方案创建或调整平台任务，并生成材料提纲？不会代你向校外提交。",
      ))
    )
      return;
    this.setData({ busy: true });
    try {
      const p = this.data.plan;
      const r = await api.request("/api/plans/" + p.id + "/execute", "POST", {
        confirmed: true,
        digest: p.digest,
      });
      this.setData({ result: r });
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  async export() {
    try {
      const a = this.data.result.artifact;
      const path = wx.env.USER_DATA_PATH + "/" + a.filename;
      wx.getFileSystemManager().writeFile({
        filePath: path,
        data: a.content,
        encoding: "utf8",
        success: () =>
          wx.showModal({
            title: "提纲已保存",
            content: "已保存到小程序本地文件，可复制全文到编辑器填写。",
            showCancel: false,
          }),
        fail: api.error,
      });
      wx.setClipboardData({ data: a.content });
    } catch (e) {
      api.error(e);
    }
  },
  tasks() {
    wx.switchTab({ url: "/pages/tasks/index" });
  },
});
