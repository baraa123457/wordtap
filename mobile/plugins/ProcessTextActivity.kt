package __PACKAGE__

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast

/** Accept only explicit user-selected plain text. Never reads the clipboard or rewrites caller text. */
class ProcessTextActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val incoming = intent
        val selected = try {
            when (incoming.action) {
                Intent.ACTION_PROCESS_TEXT -> incoming.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)
                Intent.ACTION_SEND -> if (incoming.type == "text/plain") incoming.getCharSequenceExtra(Intent.EXTRA_TEXT) else null
                else -> null
            }
        } catch (_: RuntimeException) { null }
        val text = selected?.toString()?.trim().orEmpty()
        if (text.isEmpty() || text.length > 2000) {
            Toast.makeText(this, "Select 1–2,000 characters to translate", Toast.LENGTH_SHORT).show()
            finish()
            return
        }
        val uri = Uri.Builder().scheme("wordtap").authority("translate")
            .appendQueryParameter("text", text).appendQueryParameter("from", "selection")
            .appendQueryParameter("event", System.nanoTime().toString()).build()
        // Explicit component: selected text is not broadcast or handed to another app.
        startActivity(Intent(this, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = uri
            addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        })
        finish()
    }
}
