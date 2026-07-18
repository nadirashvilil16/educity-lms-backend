function pick(obj, allowedFields) {
  const result = {};

  for (const key of allowedFields) {
    if (obj[key] !== undefined) {
      result[key] = obj[key];
    }
  }

  return result;
}

module.exports = pick;
