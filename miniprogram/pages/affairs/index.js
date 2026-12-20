const api = require("../../utils/api");
Page({
  data: { items: [], visibleItems: [], query: "", filter: "all", loading: false, error: "" },
  onShow() {
    this.setData({ items: [], visibleItems: [] });
    return this.load();
  },
  async load() {
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    this.setData({ loading: true, error: "" });
    try {
      const items = await api.request("/api/affairs");
      if (revision !== this.loadRevision) return;
      this.setData({ items, error: "" });
      this.applyFilter();
    } catch (e) {
      if (revision === this.loadRevision) this.setData({ items: [], visibleItems: [], error: e.message });
    } finally {
      if (revision === this.loadRevision) this.setData({ loading: false });
    }
  },
  applyFilter() {
    const query = this.data.query.trim().toLowerCase();
    this.setData({ visibleItems: this.data.items.filter(item =>
      (this.data.filter === "all" || item.status === this.data.filter) &&
      [item.title, item.location].some(value => String(value || "").toLowerCase().includes(query))) });
  },
  search(e) {
    this.setData({ query: e.detail.value });
    this.applyFilter();
  },
  filter(e) {
    const value = e.currentTarget.dataset.filter;
    if (!["all", "active", "completed"].includes(value)) return;
    this.setData({ filter: value });
    this.applyFilter();
  },
  reset() {
    this.setData({ query: "", filter: "all" });
    this.applyFilter();
  },
  open(e) {
    wx.navigateTo({
      url: "/pages/detail/index?id=" + e.currentTarget.dataset.id,
    });
  },
  capture() {
    wx.navigateTo({ url: "/pages/capture/index" });
  },
});
