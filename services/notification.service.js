const Notification = require("../models/Notification");

async function notify(userId, type, message, relatedId) {
  return Notification.create({ userId, type, message, relatedId });
}

async function notifyMany(userIds, type, message, relatedId) {
  return Notification.insertMany(userIds.map((userId) => ({ userId, type, message, relatedId })));
}

module.exports = { notify, notifyMany };
