# Ghostflare

Ghostflare is an open-source, self-hosted publishing platform for running a single publication.

## Language

**Publication**

A site with its own content, staff and audience.

**Post**

An article in a **Publication**. Its publication status determines when it appears, and its visibility determines who can read it in full.

**Staff member**

A person with a role that grants access to a **Publication**’s administration area.

**Member**

A reader who has signed up with a **Publication**. A **Staff member** can also be a **Member** of the same publication.

**Theme**

The templates, assets and settings that define how a **Publication** appears to readers.

**Integration**

An external application connected to a **Publication** through its APIs or webhooks.

## Migration

**Code migration**

The port of Ghost's source code to the new stack, with Ghost's publishing behavior as the reference.

**Publication import**

The transfer of an existing **Publication** and its data from Ghost into Ghostflare.

**Ghost baseline**

The fixed release of Ghost that defines expected behavior during the **Code migration**.

**Feature parity**

Agreement between Ghostflare and the **Ghost baseline** on what readers, staff and API clients can observe for a given feature. Intentional differences are recorded separately.

**Migration manifest**

The inventory of modules in the **Ghost baseline**, each linked to its migration decision, dependencies, progress and verification evidence.
