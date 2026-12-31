# guacd for RDP and VNC, built by us: the official 1.6.0 image stands on an Alpine, OpenSSL and FreeRDP without support.
# Sources are pinned by commit. guacamole-server is the branch staging/1.6.1, which is not released yet.
FROM alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2 AS build
RUN apk add --no-cache autoconf automake build-base cairo-dev cjson-dev cjson-static cmake grep icu-dev krb5-dev libjpeg-turbo-dev \
    libpng-dev libtool libvncserver-dev libwebp-dev linux-headers openssl-dev pkgconf util-linux-dev zlib-dev

# FreeRDP 3.35.1
ADD https://github.com/FreeRDP/FreeRDP.git#99feb58123c83346e5135378928383dd556ade0b /src/freerdp
RUN cmake -S /src/freerdp -B /src/freerdp/build -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/opt/guacamole \
      -DCMAKE_INSTALL_LIBDIR=lib -DBUILTIN_CHANNELS=OFF -DCHANNEL_URBDRC=OFF -DWITH_CHANNELS=ON -DWITH_CLIENT=ON \
      -DWITH_CLIENT_SDL=OFF -DWITH_WEBVIEW=OFF -DWITH_SERVER=OFF -DWITH_SERVER_INTERFACE=OFF -DWITH_X11=OFF -DWITH_WAYLAND=OFF \
      -DWITH_ALSA=OFF -DWITH_PULSE=OFF -DWITH_CUPS=OFF -DWITH_PCSC=OFF -DWITH_PKCS11=OFF -DWITH_FUSE=OFF -DWITH_FFMPEG=OFF \
      -DWITH_SWSCALE=OFF -DWITH_LIBSYSTEMD=OFF -DWITH_MANPAGES=OFF -DWITH_KRB5=ON \
 && cmake --build /src/freerdp/build -j "$(nproc)" && cmake --install /src/freerdp/build

# guacamole-server, staging/1.6.1
ADD https://github.com/apache/guacamole-server.git#59fa92bfc8bd6df4f0392fe99dfc78b0a0457cc7 /src/guacamole
WORKDIR /src/guacamole
RUN autoreconf -fi \
 && PKG_CONFIG_PATH=/opt/guacamole/lib/pkgconfig LDFLAGS=-L/opt/guacamole/lib \
    ./configure --prefix=/opt/guacamole --disable-guacenc --disable-guaclog --with-freerdp-plugin-dir=/opt/guacamole/lib/freerdp3 CPPFLAGS=-Wno-error=deprecated-declarations \
 && make -j "$(nproc)" && make install \
 && test -e /opt/guacamole/lib/libguac-client-rdp.so && test -e /opt/guacamole/lib/libguac-client-vnc.so \
 && scanelf --needed --nobanner --format '%n#p' --recursive /opt/guacamole | tr ',' '\n' | sort -u \
    | grep -v -e '^libguac' -e freerdp -e winpr | sed 's/^/so:/' > /opt/guacamole/DEPENDENCIES \
 && rm -rf /opt/guacamole/include /opt/guacamole/lib/cmake /opt/guacamole/lib/pkgconfig

FROM alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2
COPY --from=build /opt/guacamole /opt/guacamole
RUN apk add --no-cache ca-certificates netcat-openbsd \
 && xargs apk add --no-cache < /opt/guacamole/DEPENDENCIES \
 && adduser -D -u 1000 guacd \
 && mkdir /files /recordings && chown guacd:guacd /files /recordings
ENV LC_ALL=C.UTF-8 LD_LIBRARY_PATH=/opt/guacamole/lib
USER guacd
CMD ["/opt/guacamole/sbin/guacd", "-f", "-b", "0.0.0.0", "-L", "info"]
