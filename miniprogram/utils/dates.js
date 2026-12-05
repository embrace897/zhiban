function campusTimestamp(value) {
  const parts = value.match(/\d+/g).map(Number);
  return (
    Date.UTC(
      parts[0],
      parts[1] - 1,
      parts[2],
      parts.length > 3 ? parts[3] : 23,
      parts.length > 4 ? parts[4] : 59,
    ) -
    8 * 3600000
  );
}
function decorate(tasks, timestamp = Date.now()) {
  return tasks
    .map((task) => {
      const remaining = campusTimestamp(task.due) - timestamp;
      return {
        ...task,
        overdue: !task.done && remaining < 0,
        dueSoon: !task.done && remaining >= 0 && remaining <= 86400000,
      };
    })
    .sort(
      (a, b) =>
        Number(a.done) - Number(b.done) ||
        campusTimestamp(a.due) - campusTimestamp(b.due),
    );
}
module.exports = { campusTimestamp, decorate };
