-- Ghost's owner setup adds a period to the schema's default description.
ALTER TABLE publication ADD COLUMN description TEXT NOT NULL
    DEFAULT 'Thoughts, stories and ideas.';
ALTER TABLE publication ADD COLUMN navigation TEXT NOT NULL
    DEFAULT '[{"label":"Home","url":"/"},{"label":"About","url":"/about/"}]'
    CHECK (json_valid(navigation) AND json_type(navigation) = 'array');
ALTER TABLE publication ADD COLUMN secondary_navigation TEXT NOT NULL
    DEFAULT '[{"label":"Sign up","url":"#/portal/"}]'
    CHECK (json_valid(secondary_navigation) AND json_type(secondary_navigation) = 'array')
    CONSTRAINT publication_size CHECK (
        octet_length(title) + octet_length(description) +
        octet_length(navigation) + octet_length(secondary_navigation) <= 1999900
    );
