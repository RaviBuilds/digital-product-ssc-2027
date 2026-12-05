/**
 * Keeps the permanent order link out of analytics.
 *
 * The saved/WhatsApp link is /success/?order=<ref>&token=<recovery token>. The token is a capability for the buyer's files, so it must not
 * reach Meta Pixel, Google Tag Manager or a Referer header, all of which can read the page URL. This script runs first in <head>, before any
 * tag. On /success only, it copies the two parameters into sessionStorage (this tab) and removes them from the address bar with
 * history.replaceState. components/OrderStatusView.tsx then adopts them (lib/orderStatus.ts, adoptHandoffSession). Any other page, or a
 * missing parameter, is a no-op. Errors are swallowed: on failure the page still works from the query string.
 */
export const HANDOFF_KEY = "phixl:handoff";

export const handoffScript = `(function(){try{var l=location;if(l.pathname.indexOf('/success')!==0)return;var p=new URLSearchParams(l.search);var o=p.get('order'),t=p.get('token');if(!o||!t)return;sessionStorage.setItem('${HANDOFF_KEY}',JSON.stringify({o:o,t:t}));p.delete('order');p.delete('token');var q=p.toString();history.replaceState(null,'',l.pathname+(q?'?'+q:'')+l.hash)}catch(e){}})();`;
