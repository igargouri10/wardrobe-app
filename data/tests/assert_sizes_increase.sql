-- Within a chart, a bigger size never covers smaller bodies than the size before it.
select *
from (
    select *, lag(min_cm) over (partition by brand, line, garment, fit, measure order by size_order) as prev_min
    from {{ ref('int_size_ranges') }}
)
where prev_min is not null and min_cm < prev_min
