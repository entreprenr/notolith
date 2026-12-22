#!/usr/bin/env python3
"""Loopback OAuth + MCP fixture for the native tests. No external account required."""
import base64
import hashlib
import json
import sys
from http.server import BaseHTTPRequestHandler
from socketserver import TCPServer
from urllib.parse import parse_qs, urlencode, urlsplit


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, data=None, status=200, **headers):
        self.send_response(status)
        for key, value in headers.items():
            self.send_header(key, value)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        if data is not None:
            self.wfile.write(json.dumps(data).encode())

    def do_GET(self):
        path = urlsplit(self.path)
        if path.path == "/.well-known/oauth-protected-resource/mcp":
            self.send({"resource": resource, "authorization_servers": [origin]})
        elif path.path == "/.well-known/oauth-authorization-server":
            metadata = {
                "issuer": origin,
                "authorization_endpoint": origin + "/authorize",
                "registration_endpoint": origin + "/register",
                "token_endpoint": origin + "/token",
                "code_challenge_methods_supported": ["S256"],
                "authorization_response_iss_parameter_supported": True,
                "response_types_supported": ["code"],
                "token_endpoint_auth_methods_supported": ["none"],
            }
            if mode != "unsupported":
                metadata["revocation_endpoint"] = origin + "/revoke"
            self.send(metadata)
        elif path.path == "/revocations":
            self.send(server.revocations)
        elif path.path == "/authorize":
            params = parse_qs(path.query)
            assert params["client_id"] == ["test-client"]
            assert params["redirect_uri"] == [server.redirect]
            assert params["resource"] == [resource]
            assert params["scope"] == ["read"]
            assert params["code_challenge_method"] == ["S256"]
            server.challenge = params["code_challenge"][0]
            result = urlencode({"state": params["state"][0], "code": "test-code", "iss": origin})
            self.send(status=302, Location=server.redirect + "?" + result)
        else:
            self.send(status=404)

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if self.path == "/register":
            data = json.loads(body)
            assert data["client_name"] == "Notolith"
            assert data["token_endpoint_auth_method"] == "none"
            server.redirect = data["redirect_uris"][0]
            assert server.redirect.startswith("http://127.0.0.1:")
            self.send({"client_id": "test-client", "redirect_uris": [server.redirect]}, 201)
        elif self.path == "/revoke":
            assert self.headers["Content-Type"] == "application/x-www-form-urlencoded"
            params = parse_qs(body.decode())
            assert params["client_id"] == ["test-client"]
            hint = params["token_type_hint"][0]
            prefix = {"refresh_token": "refresh", "access_token": "token"}[hint]
            assert params["token"] == [f"{prefix}-{server.version}"]
            server.revocations.append(hint)
            if mode == "failure":
                self.send(status=503)
            else:
                server.revoked = True
                self.send(status=200)
        elif self.path == "/token":
            if server.revoked:
                self.send({"error": "invalid_grant"}, 400)
                return
            params = parse_qs(body.decode())
            assert params["client_id"] == ["test-client"]
            assert params["resource"] == [resource]
            if params["grant_type"] == ["authorization_code"]:
                assert params["code"] == ["test-code"]
                digest = hashlib.sha256(params["code_verifier"][0].encode()).digest()
                assert base64.urlsafe_b64encode(digest).decode().rstrip("=") == server.challenge
                server.version = 1
            else:
                assert params["grant_type"] == ["refresh_token"]
                assert params["refresh_token"] == [f"refresh-{server.version}"]
                server.version += 1
            self.send({"access_token": f"token-{server.version}", "token_type": "Bearer",
                       "expires_in": 3600, "refresh_token": f"refresh-{server.version}"})
        elif self.path == "/mcp":
            if server.revoked or self.headers.get("Authorization") != f"Bearer token-{server.version}":
                metadata = origin + "/.well-known/oauth-protected-resource/mcp"
                self.send(status=401, **{"WWW-Authenticate": f'Bearer resource_metadata="{metadata}", scope="read"'})
                return
            request = json.loads(body)
            if "id" not in request:
                self.send(status=202)
                return
            method = request["method"]
            if method == "initialize":
                assert request["params"]["clientInfo"]["name"] == "Notolith"
                result = {"protocolVersion": request["params"]["protocolVersion"],
                          "capabilities": {"tools": {}}, "serverInfo": {"name": "Private", "version": "1"}}
            elif method == "tools/list":
                result = {"tools": [{"name": "read", "inputSchema": {"type": "object"},
                                     "annotations": {"readOnlyHint": not server.called}}], "ttlMs": 60000}
            elif method == "tools/call":
                assert request["params"]["name"] == "read" and not server.called
                server.called = True
                result = {"content": [{"type": "text", "text": f"Private result {server.version}"}]}
            else:
                self.send(status=400)
                return
            self.send({"jsonrpc": "2.0", "id": request["id"], "result": result})
        else:
            self.send(status=404)


# HTTPServer looks up the machine's fully qualified hostname on every bind.
server = TCPServer(("127.0.0.1", 0), Handler)
mode = sys.argv[1] if len(sys.argv) > 1 else "supported"
server.revocations = []
server.version = 0
server.called = False
server.revoked = False
origin = f"http://localhost:{server.server_address[1]}"
resource = origin + "/mcp"
print(resource, flush=True)
server.serve_forever()
