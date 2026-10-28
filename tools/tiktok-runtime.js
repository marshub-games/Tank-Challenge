'use strict';
// Run before the Cocos mini game adapter so both platform namespace locations
// resolve to the API provided by the TikTok runtime.
(function (root) {
  var gameGlobal = typeof GameGlobal !== 'undefined' ? GameGlobal : root;
  var api = (root.TTMinis && root.TTMinis.game) ||
    (gameGlobal.TTMinis && gameGlobal.TTMinis.game) || root.tt || gameGlobal.tt;
  if (!api) throw new Error('TikTok mini game runtime API unavailable');
  if (!root.tt) root.tt = api;
  if (!gameGlobal.tt) gameGlobal.tt = api;
})(typeof globalThis !== 'undefined' ? globalThis : GameGlobal);
