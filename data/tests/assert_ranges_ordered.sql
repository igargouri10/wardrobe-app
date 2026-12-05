-- Every range has min <= max.
select * from {{ ref('int_size_ranges') }} where min_cm > max_cm
