package authz.user

band_function if {
  input.cloudbase.entrypoint_type == "tcbopenapi"
  input.cloudbase.resource_type == "functions"
  input.request.path == "/v1/functions/band-api"
}

band_function if {
  input.cloudbase.entrypoint_type == "tcbopenapi"
  input.cloudbase.resource_type == "functions"
  startswith(input.request.path, "/v1/functions/band-api/")
}

signed_user if {
  input.subject.auth_type in {"authenticated", "external", "internal"}
  input.subject.user_id != ""
}

allow if {
  band_function
  signed_user
}

deny contains "band-api requires a signed-in user" if {
  band_function
  not signed_user
}

band_rpc if {
  input.cloudbase.entrypoint_type == "tcbopenapi"
  input.request.path in {"/v1/rdb/rest/rpc/band_api", "/v1/rdb/rest/rpc/band_backup"}
}

backend_credential if {
  input.subject.auth_type in {"administrator", "service_role"}
}

allow if {
  band_rpc
  backend_credential
}

deny contains "band RPC requires a backend credential" if {
  band_rpc
  not backend_credential
}
