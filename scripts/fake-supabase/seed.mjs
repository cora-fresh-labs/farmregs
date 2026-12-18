// Seed data for the local fake Supabase. TEST DATA ONLY.
// Every row's title or name starts with "Test data:" so nobody mistakes it
// for real regulation text. Nothing here describes a real rule.

export const IDS = {
  CA: '11111111-1111-4111-8111-111111111111',
  IA: '22222222-2222-4222-8222-222222222222',
  TX: '33333333-3333-4333-8333-333333333333',
  NY: '44444444-4444-4444-8444-444444444444',
  CA_SAC: 'aaaaaaaa-0000-4000-8000-000000000001',
  CA_FRESNO: 'aaaaaaaa-0000-4000-8000-000000000002',
  IA_STORY: 'aaaaaaaa-0000-4000-8000-000000000003',
}

const TD = 'Test data:'

function state(id, abbr, label, status, statusLabel, counts) {
  const total = counts.unrestricted + counts.permitRequired + counts.prohibited + counts.noLocalRules
  return {
    id,
    abbr,
    name: `${TD} ${label}`,
    country: 'US',
    status,
    status_label: statusLabel,
    summary: `${TD} placeholder summary for ${label}. Not a real regulation.`,
    total_markets: total,
    counts,
  }
}

function market(id, stateId, slug, label, status, extra = {}) {
  return {
    id,
    state_id: stateId,
    slug,
    name: `${TD} ${label}`,
    type: 'County',
    county: label.replace(/ County$/, ''),
    status,
    permit_required: status === 'Permit Required',
    last_verified: '2026-01-01',
    fsma: { status: 'Qualified exempt', details: `${TD} sample FSMA note for ${label}.` },
    sales_threshold: { federal: '$25,000', state: 'N/A', details: `${TD} sample threshold note.` },
    cottage_food: { allowed: true, revenueCap: '$50,000', details: `${TD} sample cottage food note.` },
    permits: { types: [`${TD} sample vendor permit`, `${TD} sample health permit`], details: `${TD} sample permit note.` },
    zoning: { details: `${TD} sample zoning note.` },
    labeling: { details: `${TD} sample labeling note.` },
    organic: { required: false, details: `${TD} sample organic note.` },
    pesticides: { details: `${TD} sample pesticide note.` },
    water: { details: `${TD} sample water note.` },
    direct_sales: { channels: ['Farm stand', 'Farmers market'], details: `${TD} sample direct sales note.` },
    tax: { salesTaxExempt: true, details: `${TD} sample tax note.` },
    official_urls: [{ url: 'https://example.com/test-data', label: `${TD} example link` }],
    ...extra,
  }
}

function update(i, source, severity, changeType, daysAgo, extra = {}) {
  const detected = new Date(Date.UTC(2026, 11, 14) - daysAgo * 86400000).toISOString()
  return {
    id: `bbbbbbbb-0000-4000-8000-${String(i).padStart(12, '0')}`,
    source,
    title: `${TD} sample ${source} change number ${i}`,
    summary: `${TD} plain-language sample summary for change ${i}. Not a real rule.`,
    change_type: changeType,
    severity,
    source_url: `https://example.com/test-data/change-${i}`,
    detected_at: detected,
    effective_date: i % 3 === 0 ? '2027-01-01' : null,
    state_id: null,
    market_id: null,
    ...extra,
  }
}

export function seed() {
  const sources = ['USDA', 'FDA', 'EPA', 'state_ag_dept']
  const severities = ['info', 'warning', 'critical']
  const types = ['new_rule', 'amendment', 'guidance', 'deadline']
  const updates = []
  for (let i = 1; i <= 24; i++) {
    const extra = {}
    if (i === 2 || i === 7) extra.state_id = IDS.CA
    if (i === 5) Object.assign(extra, { state_id: IDS.CA, market_id: IDS.CA_SAC })
    if (i === 9) extra.state_id = IDS.IA
    updates.push(update(i, sources[i % 4], severities[i % 3], types[i % 4], i, extra))
  }

  return {
    fr_states: [
      state(IDS.CA, 'CA', 'California', 'moderate', 'Moderate', { unrestricted: 1, permitRequired: 1, prohibited: 0, noLocalRules: 0 }),
      state(IDS.IA, 'IA', 'Iowa', 'grower-friendly', 'Grower-friendly', { unrestricted: 1, permitRequired: 0, prohibited: 0, noLocalRules: 0 }),
      state(IDS.TX, 'TX', 'Texas', 'strict', 'Strict', { unrestricted: 0, permitRequired: 0, prohibited: 0, noLocalRules: 0 }),
      state(IDS.NY, 'NY', 'New York', 'mixed', 'Mixed', { unrestricted: 0, permitRequired: 0, prohibited: 0, noLocalRules: 0 }),
    ],
    fr_markets: [
      market(IDS.CA_SAC, IDS.CA, 'sacramento-county', 'Sacramento County', 'Permit Required'),
      market(IDS.CA_FRESNO, IDS.CA, 'fresno-county', 'Fresno County', 'Unrestricted'),
      market(IDS.IA_STORY, IDS.IA, 'story-county', 'Story County', 'Unrestricted'),
    ],
    farm_regulations: [
      { id: 'cccccccc-0000-4000-8000-000000000001', title: `${TD} sample federal produce rule`, agency: 'FDA', state: null, farm_types: ['specialty_crop', 'organic'], category: 'food_safety', summary: `${TD} sample regulation summary.`, full_url: 'https://example.com/test-data', severity: 'critical', country: 'US' },
      { id: 'cccccccc-0000-4000-8000-000000000002', title: `${TD} sample pesticide record rule`, agency: 'EPA', state: null, farm_types: null, category: 'pesticides', summary: `${TD} sample regulation summary.`, full_url: 'https://example.com/test-data', severity: 'warning', country: 'US' },
      { id: 'cccccccc-0000-4000-8000-000000000003', title: `${TD} sample state labeling rule`, agency: 'State', state: 'California', farm_types: null, category: 'labeling', summary: `${TD} sample regulation summary.`, full_url: 'https://example.com/test-data', severity: 'info', country: 'US' },
      { id: 'cccccccc-0000-4000-8000-000000000004', title: `${TD} sample Australian rule`, agency: 'FSANZ', state: null, farm_types: null, category: 'food_safety', summary: `${TD} sample regulation summary.`, full_url: 'https://example.com/test-data', severity: 'info', country: 'AU' },
    ],
    fr_regulation_updates: updates,
  }
}
