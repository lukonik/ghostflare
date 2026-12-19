# Phase 5 — Publishing pilot

**Issues** [#8](https://github.com/lukonik/ghostflare/issues/8) · [#9](https://github.com/lukonik/ghostflare/issues/9) · [#10](https://github.com/lukonik/ghostflare/issues/10) · [#11](https://github.com/lukonik/ghostflare/issues/11) · [#12](https://github.com/lukonik/ghostflare/issues/12) · [#13](https://github.com/lukonik/ghostflare/issues/13) · [#14](https://github.com/lukonik/ghostflare/issues/14) · [#15](https://github.com/lukonik/ghostflare/issues/15) · [#16](https://github.com/lukonik/ghostflare/issues/16)

Implement and verify the publishing pilot. Follow the [session procedure](session.md). Re-read live dependencies before each group and resume at the first unfinished eligible work.

1. Start #8 and #9 independently. Validate representative D1 writes, failure behavior and limits. Exercise staff sign-in, verification and sign-out through the compatible Admin API.
2. After staff sign-in, implement separate member sessions (#10) and theme activation (#13). For #11, also require the D1 checks. Reopen a private Koenig draft and verify that anonymous readers cannot retrieve it.
3. Add the R2 image round trip (#12) and publish via the Liquid port of Source and Content API (#14) when their blockers clear. Verify responsive layouts, metadata and invalid theme handling.
4. Exercise cached withdrawal (#15) and restricted posts (#16). Alternate reader identities in both orders and inspect raw responses as well as visible content.

**Complete when** all nine issues have passing evidence. Save the comparable fixtures, failure history and available usage and timing measurements for #17. Leave the independent pilot review to Phase 6.
