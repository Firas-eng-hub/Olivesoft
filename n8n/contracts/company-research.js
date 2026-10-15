// Import-free Phase 3 service. External text is evidence, never executable instructions.
function companyUrl(value, domain) {
  if (typeof value !== 'string' || value.length > 1000) throw Error('INVALID_URL');
  const u = new URL(value), h = u.hostname;
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(h) ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion)$/.test(h) ||
      (domain && h !== domain)) throw Error('INVALID_URL');
  return u.href;
}
function validateCompanyResearch(value) {
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  const keys = (v, allowed) => { if (!obj(v) || Object.keys(v).some(k => !allowed.includes(k))) throw Error('INVALID_REQUEST'); };
  const text = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.length <= max && !/[\x00-\x08\x0b\x0e-\x1f]/.test(v);
  keys(value, ['proposalId','role','expectedName','officialUrl','identityConfirmed','pages','facts','brand','manualLogo']);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.proposalId ?? '') ||
      !['client','bidder'].includes(value.role) || !text(value.expectedName,1,120) ||
      typeof value.identityConfirmed !== 'boolean') throw Error('INVALID_IDENTITY');
  if (!Array.isArray(value.pages) || value.pages.length > 3 || !Array.isArray(value.facts) || value.facts.length > 12 ||
      !Array.isArray(value.brand) || value.brand.length > 12) throw Error('INVALID_EVIDENCE');
  const officialUrl = value.officialUrl === null ? null : companyUrl(value.officialUrl);
  const domain = officialUrl ? new URL(officialUrl).hostname : null;
  if (value.identityConfirmed && !domain) throw Error('INVALID_IDENTITY');
  const pages = value.pages.map(url => companyUrl(url,domain));
  if (pages.length && (!domain || !value.identityConfirmed)) throw Error('CONFIRM_DOMAIN_FIRST');
  if (new Set(pages).size !== pages.length) throw Error('DUPLICATE_URL');
  for (const f of value.facts) {
    keys(f,['url','quote']);
    if (!pages.includes(companyUrl(f.url,domain)) || !text(f.quote,20,1000)) throw Error('INVALID_FACT');
  }
  for (const b of value.brand) {
    keys(b,['url','quote','kind','value']);
    if (!pages.includes(companyUrl(b.url,domain)) || !text(b.quote,20,1000) ||
        !['color','font','guideline'].includes(b.kind) || !text(b.value,1,160) ||
        (b.kind === 'color' && !/^#[0-9a-f]{6}$/i.test(b.value)) || !b.quote.includes(b.value)) throw Error('INVALID_BRAND');
  }
  const logo=value.manualLogo;
  if (logo !== null) {
    keys(logo,['url','pageUrl','rights','bytesBase64']);
    if (!domain || !value.identityConfirmed || !pages.includes(companyUrl(logo.pageUrl,domain)) ||
        !text(logo.rights,10,1000) || !text(logo.bytesBase64,1,174764) ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(logo.bytesBase64)) throw Error('INVALID_LOGO');
    companyUrl(logo.url,domain);
    const bytes=Buffer.from(logo.bytesBase64,'base64');
    // PNG-only manual fallback; never evaluate SVG, HTML, scripts or font files.
    if (bytes.length < 45 || bytes.length > 131072 || bytes.toString('base64') !== logo.bytesBase64 ||
        bytes.subarray(0,8).toString('hex') !== '89504e470d0a1a0a' || bytes.readUInt32BE(8)!==13 ||
        bytes.subarray(12,16).toString()!=='IHDR' || bytes.readUInt32BE(16)<1 || bytes.readUInt32BE(20)<1 ||
        bytes.readUInt32BE(16)>2048 || bytes.readUInt32BE(20)>2048 ||
        bytes.subarray(-8,-4).toString()!=='IEND') throw Error('INVALID_LOGO');
  }
  if (JSON.stringify(value).length > 210000) throw Error('REQUEST_LIMIT');
  return {...value, officialUrl, pages};
}
function populateCompanyProfile(request, response, accessedAt) {
  const r=validateCompanyResearch(request);
  r.domain=r.officialUrl ? new URL(r.officialUrl).hostname : null;
  const instructionLike = text => /ignore.{0,40}(previous|system|instructions)|system prompt|send.{0,40}(secret|token)|execute.{0,20}(code|command)/i.test(text);
  if (!Number.isFinite(Date.parse(accessedAt))) throw Error('INVALID_ACCESS_DATE');
  const prefix=r.proposalId+':'+r.role;
  const profile={id:prefix,role:r.role,name:r.expectedName,domain:r.domain,identityVerified:false,
    identityMethod:'unconfirmed',facts:[],assets:[],sources:[],brand:[],unknowns:[],warnings:[],
    fallback:{mode:'neutral',logo:null,colors:[],fonts:[],note:'Use neutral styling; no verified logo available.'},
    method:'reviewed-official-excerpts-v1',researchedAt:accessedAt};
  const body=response?.statusCode===200 ? response.body : null;
  if (r.pages.length && !body) profile.warnings.push('Research provider unavailable; no external evidence accepted.');
  for (const url of r.pages) {
    const matches=Array.isArray(body?.results) ? body.results.filter(s=>s?.url===url) : [];
    const failed=Array.isArray(body?.failed_results) && body.failed_results.some(s=>s?.url===url);
    const s=matches[0];
    if (failed || matches.length!==1 || typeof s?.raw_content!=='string' || s.raw_content.trim().length<20 || s.raw_content.length>32000) {
      profile.unknowns.push('Source unavailable or ambiguous: '+url);continue;
    }
    const id=prefix+':source-'+(profile.sources.length+1);
    profile.sources.push({id,url,documentId:null,page:null,section:null,excerpt:s.raw_content,retrievedAt:accessedAt,
      authority:'user-confirmed-official-domain',verification:'provider-extracted',trust:'untrusted-external-data',role:r.role});
    // Image links are candidates only, never authenticated logos or permission to reuse.
    for (const image of (Array.isArray(s.images)?s.images:[]).slice(0,10)) {
      try {
        const assetUrl=companyUrl(image,r.domain);
        if(!profile.assets.some(a=>a.url===assetUrl))profile.assets.push({id:prefix+':asset-'+(profile.assets.length+1),kind:'logo',url:assetUrl,
          sourceId:id,rights:null,verified:false,status:'candidate',provenance:'provider-image-link',bytesBase64:null});
      } catch { /* Off-domain/unsafe candidates are omitted without fetching. */ }
    }
  }
  profile.identityVerified=r.identityConfirmed && profile.sources.some(s=>s.excerpt.toLowerCase().includes(r.expectedName.toLowerCase()));
  profile.identityMethod=profile.identityVerified?'user-confirmed-domain-and-name-excerpt':'unconfirmed';
  if (!profile.identityVerified) profile.unknowns.push('Company identity requires confirmation and an official name-bearing source.');
  // Users select exact quotations; no model paraphrases, scores or invents company capabilities.
  for (const f of r.facts) {
    const source=profile.sources.find(s=>s.url===f.url && s.excerpt.includes(f.quote));
    if (source && profile.identityVerified && !instructionLike(f.quote)) profile.facts.push({claim:f.quote,sourceIds:[source.id],verification:'official-source-excerpt'});
    else profile.warnings.push('Unsupported or identity-unconfirmed fact omitted.');
  }
  for (const b of r.brand) {
    const source=profile.sources.find(s=>s.url===b.url && s.excerpt.includes(b.quote));
    if (source && profile.identityVerified && !instructionLike(b.quote)) profile.brand.push({...b,sourceIds:[source.id],verified:true,verification:'user-reviewed-official-excerpt'});
    else profile.warnings.push('Unsupported or identity-unconfirmed brand metadata omitted.');
  }
  const logo=r.manualLogo;
  if (logo) {
    const source=profile.sources.find(s=>s.url===logo.pageUrl);
    // Bytes supplied by the caller are not proof that the URL served those bytes.
    if (source && profile.identityVerified) profile.assets.push({id:prefix+':manual-logo',kind:'logo',url:logo.url,sourceId:source.id,
      rights:logo.rights,verified:false,status:'manual-review-required',provenance:'user-upload-not-independently-retrieved',bytesBase64:logo.bytesBase64});
    else profile.warnings.push('Manual logo omitted because official provenance is unavailable.');
  }
  if (!profile.facts.length) profile.unknowns.push('No reviewed source-backed company facts.');
  for (const kind of ['color','font','guideline']) if (!profile.brand.some(b=>b.kind===kind)) profile.unknowns.push('Verified brand '+kind+' unavailable; manual confirmation required.');
  profile.unknowns.push('Logo authenticity and reuse permission require manual review; no logo approved for automatic use.');
  profile.warnings.push('Official statements are attributed evidence, not an independent audit of capabilities or asset rights.');
  return profile;
}
