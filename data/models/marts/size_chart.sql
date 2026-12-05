-- One row per brand x line x garment x fit x size, measures as columns (cm, rounded to 0.1).
select
    brand,
    line,
    garment,
    fit,
    size_label,
    size_order,
    round(max(case when measure = 'chest'  then min_cm end), 1) as chest_min_cm,
    round(max(case when measure = 'chest'  then max_cm end), 1) as chest_max_cm,
    round(max(case when measure = 'waist'  then min_cm end), 1) as waist_min_cm,
    round(max(case when measure = 'waist'  then max_cm end), 1) as waist_max_cm,
    round(max(case when measure = 'hips'   then min_cm end), 1) as hips_min_cm,
    round(max(case when measure = 'hips'   then max_cm end), 1) as hips_max_cm,
    round(max(case when measure = 'inseam' then min_cm end), 1) as inseam_min_cm,
    round(max(case when measure = 'inseam' then max_cm end), 1) as inseam_max_cm,
    round(max(case when measure = 'foot'   then min_cm end), 1) as foot_min_cm,
    round(max(case when measure = 'foot'   then max_cm end), 1) as foot_max_cm,
    min(source_url) as source_url,
    min(checked_on) as checked_on
from {{ ref('int_size_ranges') }}
group by all
