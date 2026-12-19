// OAuth returns to the registered base URL in the same tab.
const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const callback = params.has('code') || params.has('error');
export const travel = params.get('course') === 'travel' ||
  (callback && sessionStorage.getItem('memoria.login.course') === 'travel');
export const changeKey = travel ? 'travel:changed' : 'poe:changed';
export const courseQuery = travel ? '?course=travel' : '';
