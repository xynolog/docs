# Container Images

The container images [xynolog/images](https://github.com/xynolog/images) publishes, how they are tagged, and how to verify one before you run it. What each service does and needs is in [the service catalog](../services/OVERVIEW.md).

## Overview

Seven images are published to GitHub Container Registry, as `ghcr.io/xynolog/<image>`, for `linux/amd64` and `linux/arm64`:

`xynolog-gateway`, `xynolog-dispatcher`, `xynolog-archivist`, `xynolog-librarian`, `xynolog-worker`, `xynolog-smelter` and `xynolog-weaver`.

**Configuration is given at run time, never built in.** No image contains anything about a knowledge base, so one verified image serves every knowledge base, and a knowledge base's repository builds no image of its own. The launcher runs the image a knowledge base's documents name for each service ([Images](CONFIGURATION.md#images)), and mounts each service's configuration into it. The workers belong to no knowledge base: they run the image their own document names ([The workers' document](CONFIGURATION.md#the-workers-document)).

---

## What is in them

[![ghcr](https://img.shields.io/badge/ghcr-latest-blue)](https://github.com/orgs/xynolog/packages?repo_name=images)

All seven are Rust. Each image compiles its binary from the commit it is published from and ships it on `alpine`, with no source and no toolchain, and builds or fetches nothing when it starts. The Archivist's also carries `git`, which it stages a knowledge base's changes with. The Weaver's binary has the store of every graph database it can write, the Librarian's the reader of every graph database and vector index it can read and the driver of every model provider, and the worker's the driver of every model provider too. The worker's also carries the `typst` program, which compiles a PDF its model writes; `xynolog-pdfium`, which opens a PDF with PDFium; and the `tesseract` program, which reads a scanned page, with its data for every language Xynolog lists. Its PDFium is bblanchon's build for musl, the one [`packages/rust/pdfium/pdfium.json`](https://github.com/xynolog/images/blob/main/packages/rust/pdfium/pdfium.json) pins, with an archive and its checksum for each architecture. `xynolog-pdfium` alone is linked against it, dynamically; the seven services' own binaries are linked statically.

**The language data makes the worker's image 81 MB larger.** Every worker's image has all of it, and no setting leaves a language out. The image fetches none when it runs. [`packages/rust/tesseract/languages.json`](https://github.com/xynolog/images/blob/main/packages/rust/tesseract/languages.json) names each language's files, where they come from, and a checksum for each. English is Alpine's own package.

| Image | Built from | Dockerfile |
|---|---|---|
| `xynolog-gateway` | Rust, `images/gateway` | [images/gateway/Dockerfile](https://github.com/xynolog/images/blob/main/gateway/Dockerfile) |
| `xynolog-dispatcher` | Rust, `images/dispatcher` | [images/dispatcher/Dockerfile](https://github.com/xynolog/images/blob/main/dispatcher/Dockerfile) |
| `xynolog-archivist` | Rust, `images/archivist` | [images/archivist/Dockerfile](https://github.com/xynolog/images/blob/main/archivist/Dockerfile) |
| `xynolog-smelter` | Rust, `images/smelter` | [images/smelter/Dockerfile](https://github.com/xynolog/images/blob/main/smelter/Dockerfile) |
| `xynolog-weaver` | Rust, `images/weaver` | [images/weaver/Dockerfile](https://github.com/xynolog/images/blob/main/weaver/Dockerfile) |
| `xynolog-librarian` | Rust, `images/librarian` | [images/librarian/Dockerfile](https://github.com/xynolog/images/blob/main/librarian/Dockerfile) |
| `xynolog-worker` | Rust, `images/worker` | [images/worker/Dockerfile](https://github.com/xynolog/images/blob/main/worker/Dockerfile) |

Each one's port, configuration and dependencies are in [the service catalog](../services/OVERVIEW.md).

They share one workflow, [publish-service-images.yml](https://github.com/xynolog/images/blob/main/.github/workflows/publish-service-images.yml). How a release is published is in the contributor's [Release Process](../../contributor/RELEASE.md), and building them from a checkout is in [Local Development](../../contributor/LOCAL-DEVELOPMENT.md).

---

## Versioning

Every image carries the same version, the one in [`version.json`](https://github.com/xynolog/images/blob/main/version.json), and gets these tags:

- **The version**, such as `<version>` for a release or `<version>-build.<n>` for a development build.
- **The commit**: `sha-<commit>`, the short SHA the image was built from.
- **`latest`**, which moves to each release as it is published.

A tag can be moved; a digest cannot. To pin exactly what you verified, reference the image by digest.

---

## Supply-Chain Verification

Every image published to GHCR carries two cryptographic attestations
stored as OCI artifacts alongside the image:

- **Build provenance** — SLSA-style attestation tying the image
  digest to the GitHub Actions workflow run, commit SHA, and
  workflow inputs. Signed via Sigstore using a short-lived
  certificate issued by Fulcio against the workflow's OIDC token.
- **SBOM** (Software Bill of Materials) — SPDX 2.3 listing of all
  OS packages and language libraries in the image, generated by
  Trivy at build time and signed the same way.

Each image is also scanned by Trivy for `HIGH` and `CRITICAL`
vulnerabilities and for secrets before it is pushed. A vulnerability that
has a fix available, or any secret, fails the publish, so such an image
never reaches the registry. Each passes a licence policy as well.

### What `xynolog start` checks

Before it tears down or runs anything, `xynolog start` verifies each of Xynolog's images that it is about to run: the services' images the knowledge base's documents name, and the workers'.

- It reads the image's digest from its registry, and the build provenance attested of that digest. GHCR keeps an image's attestations under the tag `sha256-<digest>`.
- It checks the attestation's signature against Sigstore's public trusted root, which it reads through TUF and keeps under the launcher's data directory until the root's metadata expires.
- The signer must be GitHub Actions running `publish-service-images.yml` of `xynolog/images` at a release tag (`refs/tags/v…`). An image built from a branch, by another workflow or from another repository is refused.

A verified image is pulled and run by its digest, `name:tag@sha256:<digest>`, so a tag moved afterwards changes nothing that runs. An image that does not verify does not run, and the start stops before it touches the stack that is running.

An image tagged `:local` is built on this machine and never pulled, so no release vouches for it. It runs unverified, and every start names it in a warning: it is for development only.

### Verify the image you pulled

Requires the [GitHub CLI](https://cli.github.com/). No keys to
manage — verification uses Sigstore's transparency log.

The signer is the one `xynolog start` requires: the publish workflow of
`xynolog/images`, at the release's tag.

```bash
# <image> is any of the seven: xynolog-gateway, xynolog-archivist,
# xynolog-librarian, xynolog-worker, xynolog-smelter, xynolog-weaver,
# xynolog-dispatcher
gh attestation verify \
  oci://ghcr.io/xynolog/<image>:VERSION \
  --repo xynolog/images \
  --cert-identity https://github.com/xynolog/images/.github/workflows/publish-service-images.yml@refs/tags/vVERSION
```

`--cert-identity` holds the signer to one workflow at one tag. `--owner`
accepts any workflow of any repository in the organization, and
`--signer-workflow` any workflow whose path begins with the one named, at
any ref: both pass images `xynolog start` refuses.

A successful verification confirms:

1. The image digest you pulled matches the digest the workflow
   built and pushed.
2. The image was built from `xynolog/images` by its publish
   workflow, run at the tag `vVERSION`, from the commit and with the
   inputs recorded in the attestation.
3. The signing certificate was issued by Sigstore's Fulcio CA to
   that workflow's OIDC identity.

If verification fails, **do not run the image** — it has been
tampered with, was published outside the official workflow, or the
attestations were stripped.

### Inspecting the SBOM

The SBOM attestation is itself an OCI artifact, signed by the same
workflow as the build provenance. Verify it under the same signer, by its
predicate type, and print the SPDX document it carries:

```bash
gh attestation verify \
  oci://ghcr.io/xynolog/<image>:VERSION \
  --repo xynolog/images \
  --cert-identity https://github.com/xynolog/images/.github/workflows/publish-service-images.yml@refs/tags/vVERSION \
  --predicate-type https://spdx.dev/Document \
  --format json --jq '.[0].verificationResult.statement.predicate'
```

`gh attestation download` fetches attestations without checking who
signed them.

The document lists every package in the image with version,
license, and supplier — useful for vulnerability triage when a CVE
lands and you need to know whether your running image contains the
affected package.

---

## Registry Links

- **Container images:** https://github.com/orgs/xynolog/packages?repo_name=images

---

## Support

For issues related to container images:
- **Bug reports:** https://github.com/xynolog/images/issues
- **Security issues:** See [SECURITY.md](./SECURITY.md)