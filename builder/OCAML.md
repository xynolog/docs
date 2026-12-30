# Build with the OCaml SDK

The [OCaml SDK README](https://github.com/xynolog/sdk/blob/main/ocaml/sdk/README.md) is the reference. The examples here use `Xynolog.Client` from an Eio application.

## Install

`xynolog` is not in opam's repository yet. Each [release of the SDK](https://github.com/xynolog/sdk/releases/latest) has its source as a file of its own, which opam installs by its address, where `<version>` is the release's:

```sh
opam pin add xynolog https://github.com/xynolog/sdk/releases/download/v<version>/xynolog.<version>.tar.gz
```

Then add `xynolog` to your application's Dune `libraries` stanza. It needs OCaml 5.5 or later.

## Connect and manage lifetimes

Create the client inside an Eio switch. Give `Client.connect` the gateway's address as `~gateway`, and your HTTP adapter as `~call`. The adapter receives the method, path, query, headers, and request body and returns the status, headers, and streaming response body. The path is the whole path of the request's URL, percent-encoded: put it in place of the gateway's own. The query is a list of names and values, which the adapter percent-encodes into the URL; most requests have none, and a read by checksum has one. [A first program](https://github.com/xynolog/sdk/blob/main/ocaml/sdk/README.md#a-first-program) in the SDK's README has a whole adapter. The adapter handles TLS. Give `Client.connect` the channels its bus subscribes to as `~global`; it assumes none of its own. A full client gives it `Bus_registry.bridged_channels`, generated from the registry, and a worker gives it its own.

For a script, use device sign-in or a sign-in kept in the [sign-in store](./SIGN-IN.md#the-sign-in-store). For an interactive client, use the registry's durable redirect flow. `Registry.start_kept_session` builds the credential session for a registered knowledge base, and `State_units.Session.make` exposes the current credential, confirmed principal, and stream state. `State_units.Session.errors` says the session's own errors and its client's failures, in the order met. When the application is finished, close the client first and then dispose the session state, so what the client's closing flush meets is said before the errors end.

## Read and observe a resource

Parse a resource identifier with `Identifiers.Resource_id.of_string`. Pass the identifier and your client to `Client.Browse.resource`. Read with `Client.fresh` or subscribe with `Client.observe`. The observation returns a release function. Call it when the view closes.

See the [compiled builder example](https://github.com/xynolog/sdk/blob/main/ocaml/sdk/examples/builder.ml) for a live resource observation and a delegated marking request. The example uses the existing client and returns the observation or job release function to the caller.

## Delegate and follow a job

A job is work somebody asks for and somebody does, a person or a program. Call `Client.Mark.delegate` with the resource, a `Records.Mark_job_params.t`, and callbacks for the job, a failure and the close. To generate a resource, call `Client.Yield.delegate`. `?asked_of` names whom the job is asked of; without it, anybody may take it.

`~on_report` is given the job as it stands at each change: that it waits, that somebody holds it, how far it is, and how it ended. A complete job says in `made` what the record has of it. One that failed or was cancelled is reported, and then `~on_failure` says so. The function `delegate` returns stops following, and leaves the job as it is. Use the Mark and Yield state units when a view needs to keep the last job until it is dismissed, and `State_units.Jobs` for every job of a knowledge base or of one resource.

To do a job by hand, take it with `Client.Job.take`, and end it with `Client.Job.complete`, or give it back with `Client.Job.release`. Each answers with whether it was `accepted` and with the job, so somebody who comes too late is told who has it. For a program that takes jobs all day, see [Run a worker](https://github.com/xynolog/sdk/blob/main/ocaml/sdk/README.md#run-a-worker).
