-- Hand-entered rows, as printed on each brand's size guide. Converts inches to cm.
select
    brand,
    lower(line)                     as line,
    lower(garment)                  as garment,
    lower(fit)                      as fit,
    size_label,
    size_order,
    lower(measure)                  as measure,
    case lower(unit) when 'in' then min_value * 2.54 else min_value end as min_cm,
    case lower(unit) when 'in' then max_value * 2.54 else max_value end as max_cm,
    lower(unit)                     as unit_on_page,
    source_url,
    checked_on
from {{ ref('size_chart_raw') }}
