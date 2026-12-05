-- M0 placeholder: one normalized size-chart model built from the example seed.
-- M3 replaces the example with hand-entered brand charts (design doc §6.1).
select
    lower(brand)      as brand,
    lower(garment)    as garment,
    lower(fit)        as fit,
    size_label,
    chest_min_cm,
    chest_max_cm,
    waist_min_cm,
    waist_max_cm,
    inseam_cm,
    source_url,
    cast(checked_on as date) as checked_on
from {{ ref('size_chart_example') }}
