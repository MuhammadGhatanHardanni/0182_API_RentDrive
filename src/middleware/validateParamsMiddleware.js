const { sendError } = require('../utils/response');

const POSITIVE_INT_REGEX = /^[1-9]\d*$/;

function validatePositiveIntParam(paramName = 'id') {
  return (req, res, next, rawValue) => {
    const str = String(rawValue ?? '').trim();
    if (!POSITIVE_INT_REGEX.test(str)) {
      return sendError(res, `Parameter ${paramName} harus berupa bilangan bulat positif.`, 400);
    }
    return next();
  };
}

module.exports = {
  validatePositiveIntParam,
};
