package scienceos

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** Business error that maps directly to an HTTP status + JSON `{ "error": ... }` body. */
class ApiProblem(val status: Int, message: String) : RuntimeException(message)

private val isoFormat = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
    timeZone = TimeZone.getTimeZone("UTC")
}

fun isoFromMillis(ms: Long): String = synchronized(isoFormat) { isoFormat.format(Date(ms)) }

fun decodeStringList(text: String?): List<String> {
    if (text.isNullOrBlank()) return emptyList()
    return try {
        val el = Json.parseToJsonElement(text)
        if (el !is JsonArray) emptyList()
        else el.mapNotNull { item ->
            if (item is JsonPrimitive && item !is JsonNull && item.isString) item.content else null
        }
    } catch (_: Exception) {
        emptyList()
    }
}

fun encodeStringList(values: List<String>): String = buildJsonArray { values.forEach { add(it) } }.toString()

fun jsonQuote(value: String): String = JsonPrimitive(value).toString()

/** String field that must actually be a JSON string (numbers/null are rejected). */
fun JsonObject.stringOrNull(key: String): String? {
    val el = this[key] ?: return null
    if (el is JsonPrimitive && el !is JsonNull && el.isString) return el.content
    return null
}

/** Optional string field: absent -> null; JSON null -> null; non-string -> 400. */
fun JsonObject.optStringField(key: String): String? {
    if (!containsKey(key)) return null
    val el = this[key]
    if (el == null || el is JsonNull) return null
    if (el is JsonPrimitive && el.isString) return el.content
    throw ApiProblem(400, "$key must be a string")
}

/** Parse an optional tags array; absent -> null, present empty -> empty list. */
fun JsonObject.tagsField(): List<String>? {
    if (!containsKey("tags")) return null
    val el = this["tags"]
    if (el == null || el is JsonNull) return emptyList()
    if (el !is JsonArray) throw ApiProblem(400, "tags must be an array of strings")
    val out = mutableListOf<String>()
    for (item in el) {
        if (item !is JsonPrimitive || item is JsonNull || !item.isString) {
            throw ApiProblem(400, "tags must be an array of strings")
        }
        val t = item.content.trim()
        if (t.isNotEmpty() && !out.contains(t)) out.add(t.take(40))
    }
    return out.take(20)
}

fun normalizeTagsField(body: JsonObject): List<String>? = body.tagsField()
