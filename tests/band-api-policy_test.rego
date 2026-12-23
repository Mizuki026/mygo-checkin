package authz.user

function_input(path, kind, uid) := {
  "cloudbase": {"entrypoint_type": "tcbopenapi", "resource_type": "functions"},
  "subject": {"auth_type": kind, "user_id": uid},
  "request": {"path": path},
}

rpc_input(path, kind) := {
  "cloudbase": {"entrypoint_type": "tcbopenapi", "resource_type": "postgresql"},
  "subject": {"auth_type": kind, "user_id": ""},
  "request": {"path": path},
}

test_signed_function if {
  allow with input as function_input("/v1/functions/band-api", "authenticated", "member1")
  count(deny) == 0 with input as function_input("/v1/functions/band-api/invoke", "external", "member1")
}

test_unsigned_function_denied if {
  every kind in ["anon", "anonymous", "unauthenticated", "administrator"] {
    count(deny) > 0 with input as function_input("/v1/functions/band-api", kind, "")
  }
}

test_empty_uid_denied if {
  count(deny) > 0 with input as function_input("/v1/functions/band-api", "authenticated", "")
}

test_other_paths_unchanged if {
  count(deny) == 0 with input as function_input("/v1/functions/band-api-other", "anonymous", "")
  count(deny) == 0 with input as function_input("/auth/v1/signin", "unauthenticated", "")
}

test_backend_rpc_allowed if {
  every path in ["/v1/rdb/rest/rpc/band_api", "/v1/rdb/rest/rpc/band_backup"] {
    allow with input as rpc_input(path, "service_role")
    allow with input as rpc_input(path, "administrator")
    count(deny) == 0 with input as rpc_input(path, "service_role")
  }
}

test_client_rpc_denied if {
  every path in ["/v1/rdb/rest/rpc/band_api", "/v1/rdb/rest/rpc/band_backup"] {
    every kind in ["anon", "authenticated", "external"] {
      count(deny) > 0 with input as rpc_input(path, kind)
    }
  }
}
