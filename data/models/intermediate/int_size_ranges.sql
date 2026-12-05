-- Some charts print one number per size (e.g. foot length 27 cm for US 9).
-- Turn those into ranges that meet halfway between neighbouring sizes, so every size
-- covers a band of bodies and no gaps or overlaps appear.
with base as (
    select
        *,
        lag(max_cm)  over w as prev_cm,
        lead(min_cm) over w as next_cm
    from {{ ref('stg_size_chart') }}
    window w as (partition by brand, line, garment, fit, measure order by size_order)
)
select
    brand, line, garment, fit, size_label, size_order, measure, unit_on_page, source_url, checked_on,
    case
        when min_cm < max_cm then min_cm
        when prev_cm is not null then (prev_cm + min_cm) / 2
        when next_cm is not null then min_cm - (next_cm - min_cm) / 2
        else min_cm
    end as min_cm,
    case
        when min_cm < max_cm then max_cm
        when next_cm is not null then (max_cm + next_cm) / 2
        when prev_cm is not null then max_cm + (max_cm - prev_cm) / 2
        else max_cm
    end as max_cm,
    min_cm = max_cm as was_single_value
from base
