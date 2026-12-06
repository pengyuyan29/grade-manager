package cn.gradebook.app

import cn.gradebook.app.data.*
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class GradeApiTest {
    @Test fun loginEncodesCredentialsInBody() {
        MockWebServer().use { server ->
            server.enqueue(MockResponse().setBody("""{"token":"test-token","user":{}}""")); server.start()
            val result = GradeApi(server.url("/").toString().trimEnd('/')).login("student", "test-password", "test-captcha")
            val request = server.takeRequest()
            assertEquals("/api/auth/login", request.path)
            assertEquals("POST", request.method)
            assertEquals("test-password", JSONObject(request.body.readUtf8()).getString("password"))
            assertEquals("test-token", result.getString("token"))
            assertNull(request.getHeader("Authorization"))
        }
    }
    @Test fun sessionIsSentAsBearerAndErrorsArePreserved() {
        MockWebServer().use { server ->
            server.enqueue(MockResponse().setResponseCode(401).setBody("""{"error":"登录已失效"}""")); server.start()
            val error = assertThrows(ApiException::class.java) { GradeApi(server.url("/").toString().trimEnd('/')).request("/api/dataset", "test-token") }
            assertEquals(401, error.status); assertEquals("登录已失效", error.message)
            assertEquals("Bearer test-token", server.takeRequest().getHeader("Authorization"))
        }
    }
    @Test fun authenticatedRequestsNeverFollowRedirects() {
        MockWebServer().use { server -> MockWebServer().use { destination ->
            server.start(); destination.start()
            server.enqueue(MockResponse().setResponseCode(302).setHeader("Location", destination.url("/leak")).setBody("{}"))
            assertThrows(ApiException::class.java) { GradeApi(server.url("/").toString().trimEnd('/')).request("/api/dataset", "test-token") }
            assertEquals(0, destination.requestCount)
        } }
    }
    @Test fun nonJsonResponseHasReadableFailure() {
        MockWebServer().use { server ->
            server.enqueue(MockResponse().setResponseCode(502).setBody("<h1>Bad Gateway</h1>")); server.start()
            val error = assertThrows(ApiException::class.java) { GradeApi(server.url("/").toString().trimEnd('/')).request("/api/dataset") }
            assertTrue(error.message!!.contains("502"))
        }
    }
}
