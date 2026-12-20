const api = require("../../utils/api");
const connection = require("../../utils/connection");
function context() {
  const origin = JSON.stringify(connection.current());
  const token = wx.getStorageSync("zhibanToken");
  const experience = api.isExperience();
  return () => origin === JSON.stringify(connection.current()) && experience === api.isExperience() &&
    (!token || token === wx.getStorageSync("zhibanToken"));
}
function identity() { return JSON.stringify([connection.current(), wx.getStorageSync("zhibanToken"), api.isExperience()]); }
Page({
  dataPolicy() { wx.navigateTo({url: "/pages/privacy/index"}); },
  data: { affairs: [], index: 0, question: "", reply: null, busy: false, loading: false, error: "", showProcess: false,
    suggestions: ["这件事需要准备哪些材料？", "截止时间和提交平台是什么？", "我下一步应该先做什么？"] },
  async onShow() {
    const current = context();
    if (this.displayIdentity && this.displayIdentity !== identity()) {
      this.answerRevision = (this.answerRevision || 0) + 1;
      this.setData({ affairs: [], reply: null, question: "", busy: false, showProcess: false });
    }
    const revision = this.loadRevision = (this.loadRevision || 0) + 1;
    this.setData({ loading: true, error: "" });
    try {
      const a = await api.request("/api/affairs");
      if (!current() || revision !== this.loadRevision) return;
      const selected = getApp().globalData.selectedAffair;
      const i = Math.max(
        0,
        a.findIndex((x) => x.id === selected),
      );
      const previous = this.data.affairs[this.data.index];
      const changed = !a[i] || !previous || previous.id !== a[i].id || previous.revision !== a[i].revision;
      this.setData({ affairs: a, index: i });
      this.displayIdentity = identity();
      if (changed) {
        this.answerRevision = (this.answerRevision || 0) + 1;
        this.setData({ reply: null, question: "", showProcess: false, busy: false });
      }
    } catch (e) {
      if (current() && revision === this.loadRevision) this.setData({ error: e.message });
    } finally { if (revision === this.loadRevision) this.setData({ loading: false }); }
  },
  choose(e) {
    if (this.data.busy || this.data.loading) return;
    const index = Number(e.detail.value);
    if (!Number.isInteger(index) || !this.data.affairs[index]) return;
    getApp().globalData.selectedAffair = this.data.affairs[index].id;
    this.answerRevision = (this.answerRevision || 0) + 1;
    this.setData({ index, reply: null, question: "", error: "", showProcess: false });
  },
  input(e) {
    this.setData({ question: e.detail.value });
  },
  suggest(e) {
    if (this.data.busy || this.data.loading || !this.data.affairs.length) return;
    const question = e.currentTarget.dataset.question;
    if (this.data.suggestions.includes(question)) this.setData({ question });
  },
  process() { this.setData({ showProcess: !this.data.showProcess }); },
  capture() { wx.navigateTo({url: "/pages/capture/index"}); },
  async send() {
    if (this.data.busy || this.data.loading || !this.data.affairs.length) return;
    const question = this.data.question.trim();
    if (!question) { wx.showToast({title: "先写下你想问的问题", icon: "none"}); return; }
    const a = this.data.affairs[this.data.index];
    if (!a) return;
    const current = context();
    const revision = this.answerRevision = (this.answerRevision || 0) + 1;
    const active = () => current() && revision === this.answerRevision && this.data.affairs[this.data.index] && this.data.affairs[this.data.index].id === a.id;
    this.setData({ busy: true, question, error: "", reply: null, showProcess: false });
    try {
      const reply = await api.request("/api/affairs/" + a.id + "/ask", "POST", {
        question,
      });
      if (active()) this.setData({ reply });
    } catch (e) {
      if (active()) this.setData({ error: e.message });
    } finally {
      if (revision === this.answerRevision) this.setData({ busy: false });
    }
  },
  detail() {
    if (this.data.affairs.length)
      wx.navigateTo({
        url: "/pages/detail/index?id=" + this.data.affairs[this.data.index].id,
      });
  },
  copy(e) {
    wx.setClipboardData({ data: e.currentTarget.dataset.url });
  },
});
