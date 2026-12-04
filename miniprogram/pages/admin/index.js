const api = require("../../utils/api");
Page({
  data: {
    items: [],
    logs: [],
    title: "",
    content: "",
    source_url: "",
    valid_until: "",
    busy: false,
  },
  onShow() {
    this.load();
  },
  async load() {
    try {
      const [items, logs] = await Promise.all([
        api.request("/api/admin/knowledge"),
        api.request("/api/admin/audit"),
      ]);
      this.setData({ items, logs });
    } catch (e) {
      api.error(e);
    }
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  async add() {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      await api.request("/api/admin/knowledge", "POST", this.data);
      this.setData({ title: "", content: "", source_url: "", valid_until: "" });
      await this.load();
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
  async status(e) {
    const d = e.currentTarget.dataset;
    if (
      !(await api.confirm(
        "确认将此资料设为" +
          (d.status === "published" ? "发布" : "停用") +
          "状态？发布前请人工核验来源与有效期。",
      ))
    )
      return;
    try {
      await api.request("/api/admin/knowledge/" + d.id, "PATCH", {
        status: d.status,
      });
      await this.load();
    } catch (e) {
      api.error(e);
    }
  },
});
