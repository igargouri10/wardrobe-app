-- Every row cites the brand's own website (no third-party size sites).
select r.*
from {{ ref('size_chart_raw') }} r
join {{ ref('brand_domains') }} d using (brand)
where not regexp_matches(r.source_url, '^https://([a-z0-9-]+\.)*' || replace(d.domain, '.', '\.') || '(/|$)')
