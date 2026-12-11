const campaignParam=new URLSearchParams(location.search).get('mc_campaign');
const trackedCampaign=/^c-[a-f0-9]{24}$/.test(campaignParam||'')?campaignParam:null;
function recordTraffic(event) {
  navigator.sendBeacon('/api/traffic', trackedCampaign?event+'|'+trackedCampaign:event);
}

recordTraffic('view');
document.querySelectorAll('[data-product] .product-button').forEach(link => {
  const product = link.closest('[data-product]').dataset.product;
  link.addEventListener('click', () => recordTraffic(product));
  link.addEventListener('auxclick', event => {
    if (event.button === 1) recordTraffic(product);
  });
});
