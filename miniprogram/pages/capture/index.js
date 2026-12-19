const api = require("../../utils/api");
const demo = require("../../utils/demo");
const review = require("../../utils/review");
const privacyDiagnostics = require("../../utils/privacyDiagnostics");
Page({
  dataPolicy() { wx.navigateTo({url: "/pages/privacy/index"}); },
  data: {
    source: "",
    title: "",
    deadline: "",
    deadlineDate: "",
    deadlineTime: "",
    location: "",
    materialsText: "",
    parsed: false,
    busy: false,
    privacyError: "",
  },
  onLoad(o) {
    if (o && o.experience === "1" && api.isExperience()) this.sample();
  },
  input(e) {
    const field = e.currentTarget.dataset.field;
    if (field === "source" && e.detail.value !== this.data.source) {
      this.sourceRevision = (this.sourceRevision || 0) + 1;
      this.setData({ source: e.detail.value, parsed: false });
    } else if (field === "deadline") {
      this.setData({ deadline: e.detail.value, ...this.deadlineParts(e.detail.value) });
    } else this.setData({ [field]: e.detail.value });
  },
  deadlineParts(value) {
    const match = String(value || "").match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?$/);
    return { deadlineDate: match ? match[1] : "", deadlineTime: match && match[2] ? match[2] : "" };
  },
  pickDeadline(e) {
    if (this.data.busy) return;
    const field = e.currentTarget.dataset.field;
    if (!["deadlineDate", "deadlineTime"].includes(field)) return;
    const date = field === "deadlineDate" ? e.detail.value : this.data.deadlineDate;
    const time = field === "deadlineTime" ? e.detail.value : this.data.deadlineTime;
    this.setData({ deadlineDate: date, deadlineTime: time, deadline: date ? date + (time ? " " + time : "") : "" });
  },
  sample() {
    if (this.data.busy) return;
    this.sourceRevision = (this.sourceRevision || 0) + 1;
    this.setData({
      source: demo.notice(),
      parsed: false,
    });
  },
  paste() {
    if (this.data.busy) return;
      this.setData({privacyError: ""});
    const original = this.data.source;
    const revision = this.sourceRevision || 0;
    const read = () => wx.getClipboardData({
      success: (result) => {
        if (this.data.busy || original !== this.data.source || revision !== (this.sourceRevision || 0)) return;
        const value = String(result.data || "").trim();
        if (!value) { wx.showToast({title: "剪贴板里还没有通知文字", icon: "none"}); return; }
        if (value.length > 16000) { api.error({message: "通知超过16000字，请先截取本次需要办理的完整要求。"}); return; }
        this.input({currentTarget: {dataset: {field: "source"}}, detail: {value}});
      },
      fail: () => wx.showToast({title: "未能粘贴，可长按输入框粘贴", icon: "none"}),
    });
    // 仅在本人点击粘贴后请求隐私授权；拒绝授权不读取剪贴板。
    if (typeof wx.requirePrivacyAuthorize === "function") {
      wx.requirePrivacyAuthorize({
        success: () => {
          if (!this.data.busy && original === this.data.source && revision === (this.sourceRevision || 0)) read();
        },
          fail: (error) => {
            this.setData({privacyError: "隐私授权未完成，未读取剪贴板。" + privacyDiagnostics.describe(error) + "。可在数据处理说明中检查微信隐私状态；仍可手动输入。"});
            wx.showToast({title: "未读取剪贴板，可手动输入通知", icon: "none"});
          },
      });
      } else this.setData({privacyError: "当前微信版本不支持隐私授权检查，未读取剪贴板。请升级微信，或手动输入通知。"});
  },
  async parse() {
    if (this.data.busy) return;
    const source = this.data.source;
    if (!source.trim()) { wx.showToast({title: "请先粘贴或输入通知文字", icon: "none"}); return; }
    const revision = this.sourceRevision || 0;
    this.setData({ busy: true });
    try {
      const p = await api.request("/api/parse", "POST", {
        source,
      });
      if (source !== this.data.source || revision !== (this.sourceRevision || 0)) {
        wx.showToast({ title: "通知已修改，请重新提取", icon: "none" });
        return;
      }
      this.setData({
        ...p,
        ...this.deadlineParts(p.deadline),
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
    if (this.data.busy) return;
    if (!this.data.parsed) {
      api.error({ message: "请先提取并核对当前通知，修改原文后需重新提取。" });
      return;
    }
    const problem = review.validate(this.data);
    if (problem) { api.error({ message: problem }); return; }
    const reviewed = {
        source: this.data.source,
        title: this.data.title,
        deadline: this.data.deadline,
        location: this.data.location,
        materials: this.data.materialsText
          .split(/[、，,;；\n]/)
          .map((x) => x.trim())
          .filter(Boolean),
        reviewed: true,
      };
    // 先占用提交状态，避免确认框尚未返回时重复点击创建两份事务。
    this.setData({ busy: true });
    try {
      if (!(await api.confirm("我已核对原文中的标题、截止时间、地点和全部材料；未识别内容已补全。"))) return;
      const a = await api.request("/api/affairs", "POST", reviewed);
      wx.redirectTo({ url: "/pages/detail/index?id=" + a.id });
    } catch (e) {
      api.error(e);
    } finally {
      this.setData({ busy: false });
    }
  },
});
