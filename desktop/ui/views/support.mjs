import {icon} from '../modules/icons.mjs';
import {titleBlock} from '../modules/shared.mjs';
export function supportView(){
 return titleBlock('Support REVIVE')+`<section class="card narrow"><p class="lead">REVIVE is free, and stays free.</p><p>A contribution helps pay for hosting, testing and development. You choose the amount. It is optional. Contributions do not purchase rights to any game or unlock downloads.</p><div class="actions"><button type="button" class="btn primary" data-action="support-open">${icon('external',18)}<span>Contribute with Stripe</span></button></div></section>`;
}
