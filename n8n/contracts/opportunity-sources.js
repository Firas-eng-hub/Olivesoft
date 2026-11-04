// These functions are embedded into n8n Code nodes; keep them import-free.
function mapBoamp() {
  const rows = [];
  const texts = value => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(texts) : value && typeof value === 'object' ? Object.entries(value).filter(([k]) => !k.startsWith('@')).flatMap(([,v]) => texts(v)) : [];
  for (const [i, page] of $input.all().entries()) {
    if (page.json.error) { rows.push({json:{skip:true,source_error:'boamp'},pairedItem:{item:i}}); continue; }
    for (const n of page.json.results ?? []) {
      if (!/^[0-9]+-[0-9]+$/.test(String(n.idweb)) || n.nature !== 'APPEL_OFFRE') continue;
      let data = {}; try { data = JSON.parse(n.donnees || '{}'); } catch {}
      const body = [n.objet, ...texts(data)].filter(Boolean).join('\n').slice(0,20000);
      const deadline = String(n.datelimitereponse ?? '').slice(0,10) || null;
      rows.push({json:{source:'boamp',external_id:String(n.idweb),source_url:'https://www.boamp.fr/pages/avis/?q=idweb:'+n.idweb,
        title:String(n.objet).slice(0,180),organization:String(n.nomacheteur || 'Unknown buyer').slice(0,120),
        summary:body.slice(0,700),source_text:body,published_at:String(n.dateparution ?? '').slice(0,10) || null,
        deadline,deadline_kind:deadline?'tender':null,structured_deadline:deadline,language:'fr',country_code:'FR'},pairedItem:{item:i}});
    }
  }
  return rows.length ? rows : [{json:{skip:true}}];
}

function mapFindTender() {
  const rows = [];
  const text = value => String(value ?? '').slice(0,20000).replace(/<[^<>]{0,500}>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').trim();
  const englishRegion = value => /^(UK|TL)[A-K]/.test(value) || /^(UK|GB|GB-ENG|England)$/i.test(value);
  for (const [i,page] of $input.all().entries()) {
    if (page.json.error) { rows.push({json:{skip:true,source_error:'find_tender'},pairedItem:{item:i}}); continue; }
    for (const n of page.json.releases ?? []) {
      const t = n.tender ?? {};
      if (!(n.tag ?? []).some(tag => ['tender','tenderUpdate'].includes(tag)) || t.status !== 'active') continue;
      const items = t.items ?? [], lots = t.lots ?? [];
      const classifications = [t.classification,...(t.additionalClassifications ?? []),...items.flatMap(x=>[x.classification,...(x.additionalClassifications ?? [])])].filter(Boolean);
      const body = [t.title,t.description,n.description,...lots.map(l=>l.description),...(t.documents??[]).map(d=>d.description),t.contractTerms?.performanceTerms].map(text).filter(Boolean).join('\n').slice(0,20000);
      if (!classifications.some(c=>c.scheme==='CPV' && /^(72|48)/.test(String(c.id))) && !/software|cloud|cyber.?security|web.?site|application development|data platform|IT (services|consultancy)|digital (service|platform)/i.test(t.title+' '+t.description)) continue;
      const buyer = (n.parties??[]).find(p=>p.id===n.buyer?.id) ?? (n.parties??[]).find(p=>(p.roles??[]).includes('buyer'));
      const deliveries = [...items.flatMap(x=>x.deliveryAddresses??[]),...(t.deliveryAddresses??[])];
      const regions = deliveries.map(a=>a.region ?? a.countrySubdivision ?? '').filter(Boolean);
      const buyerRegion = buyer?.address?.region ?? buyer?.address?.countrySubdivision ?? '';
      // Delivery region wins over buyer location; a UK-wide delivery includes England.
      if (regions.length ? !regions.some(englishRegion) : !englishRegion(buyerRegion)) continue;
      if (!/^\d{6,}-\d{4}$/.test(String(n.id))) continue;
      const dates = [...new Set([t.tenderPeriod?.endDate,...lots.map(l=>l.tenderPeriod?.endDate)].filter(Boolean).map(d=>String(d).slice(0,10)))].sort();
      // An enquiry cutoff is never a submission deadline.
      const deadline = dates[0] ?? null;
      rows.push({json:{source:'find_tender',external_id:String(n.id),source_url:'https://www.find-tender.service.gov.uk/Notice/'+n.id,
        title:text(t.title).slice(0,180),organization:String(n.buyer?.name || buyer?.name || 'Unknown buyer').slice(0,120),
        summary:body.slice(0,700),source_text:body,published_at:String(n.date??'').slice(0,10)||null,
        deadline,deadline_kind:deadline?(dates.length>1?'tender_earliest':'tender'):null,structured_deadline:deadline,
        language:/^[a-z]{2}$/.test(n.language)?n.language:'en',country_code:'GB',region_scope:regions.join(',') || buyerRegion},pairedItem:{item:i}});
    }
  }
  return rows.length ? rows : [{json:{skip:true}}];
}

function mapHaicop() {
  const rows=[];
  const keywords=/informati|logiciel|num[ée]ri|digital|cyber|cloud|d[ée]veloppement.{0,30}(web|mobile|application)|syst[èe]me.{0,20}(int[ée]gr|information)|برمج|إعلامي|اعلامي|معلومات|منظوم|رقمن|سيبراني|تطبيق|موقع.*واب/i;
  for(const [i,page] of $input.all().entries()) {
    if(page.json.error) {rows.push({json:{skip:true,source_error:'haicop'},pairedItem:{item:i}});continue;}
    for(const n of page.json.data??[]) {
      if(!/^Tender-\d+$/.test(String(n.id)) || !keywords.test(String(n.title_fr??'')))continue;
      const title=String(n.title_fr).trim(),deadline=String(n.tenderPeriod_endDate??'').slice(0,10)||null;
      rows.push({json:{source:'haicop',external_id:n.id,source_url:'https://www.marchespublics.gov.tn/fr/appels-doffres/'+n.id,
        title:title.slice(0,180),organization:String(n.organization?.name_fr || 'Unknown buyer').slice(0,120),
        summary:title.slice(0,700),source_text:title,published_at:String(n.publication_date??'').slice(0,10)||null,
        deadline,deadline_kind:deadline?'tender':null,structured_deadline:deadline,country_code:'TN',language:/[\u0600-\u06ff]/.test(title)?'ar':'fr'},pairedItem:{item:i}});
    }
  }
  return rows.length ? rows : [{json:{skip:true}}];
}

function attachHaicopDetail() {
  const sources=$('Map HAICOP candidates').all();
  return $input.all().map((item,i)=>{
    const pair=Array.isArray(item.pairedItem)?item.pairedItem[0]:item.pairedItem;
    const src=sources[pair?.item??i]?.json;
    if(!src || src.skip)return {json:src??{skip:true},pairedItem:{item:i}};
    const detail=String(item.json.source_text??'').replace(/\s+/g,' ').trim();
    const body=detail.length>20?[src.source_text,detail].join('\n').slice(0,20000):src.source_text;
    return {json:{...src,source_text:body,summary:body.slice(0,700)},pairedItem:{item:i}};
  });
}

module.exports={mapBoamp,mapFindTender,mapHaicop,attachHaicopDetail};
