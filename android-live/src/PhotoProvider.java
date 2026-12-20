package com.benvika.wekalaos;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

// Only transient JPEG files explicitly granted to the camera app are accessible.
public final class PhotoProvider extends ContentProvider {
    static final String AUTHORITY = "com.benvika.wekalaos.photo";
    public boolean onCreate() { return true; }
    public String getType(Uri uri) { return "image/jpeg"; }
    private File resolve(Uri uri) {
        if (!AUTHORITY.equals(uri.getAuthority()) || !uri.getPath().matches("/shot-[0-9a-f-]{36}\\.jpg"))
            throw new SecurityException("Invalid capture");
        return new File(getContext().getCacheDir(), uri.getLastPathSegment());
    }
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(resolve(uri), ParcelFileDescriptor.parseMode(mode));
    }
    public Cursor query(Uri uri, String[] columns, String selection, String[] args, String sort) {
        File f = resolve(uri);
        if (columns == null) columns = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor result = new MatrixCursor(columns);
        MatrixCursor.RowBuilder row = result.newRow();
        for (String column : columns) {
            if (OpenableColumns.DISPLAY_NAME.equals(column)) row.add(f.getName());
            else if (OpenableColumns.SIZE.equals(column)) row.add(f.length());
            else row.add(null);
        }
        return result;
    }
    public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
    public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
