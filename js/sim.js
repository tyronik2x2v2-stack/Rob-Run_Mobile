/* ============================================================================ *
 * BREACH POINT — точка входа модуля симуляции.
 * Тело модуля разбито на js/sim.core.js (данные, геометрия) и
 * js/sim.match.js (класс матча): единые файлы для игры и сервера.
 * ============================================================================ */
(function (root) {
  if (typeof module === 'object' && module.exports) {
    module.exports = require('./sim.match.js');
    return;
  }
  document.write('<script src="js/sim.core.js"><\/script>');
  document.write('<script src="js/sim.match.js"><\/script>');
})(typeof self !== 'undefined' ? self : this);
