import React, { useEffect, useRef, useState } from 'react'
import io from "socket.io-client";
import { Badge, IconButton, TextField, Button } from '@mui/material';
import VideocamIcon from '@mui/icons-material/Videocam';
import VideocamOffIcon from '@mui/icons-material/VideocamOff'
import styles from "../styles/videoComponent.module.css";
import CallEndIcon from '@mui/icons-material/CallEnd'
import MicIcon from '@mui/icons-material/Mic'
import MicOffIcon from '@mui/icons-material/MicOff'
import ScreenShareIcon from '@mui/icons-material/ScreenShare';
import StopScreenShareIcon from '@mui/icons-material/StopScreenShare'
import ChatIcon from '@mui/icons-material/Chat'
import server from '../environment';

const server_url = server;
var connections = {};
const peerConfigConnections = {
    "iceServers": [{ "urls": "stun:stun.l.google.com:19302" }]
}

export default function VideoMeetComponent() {
    var socketRef = useRef();
    let socketIdRef = useRef();
    let localVideoref = useRef();
    let [videoAvailable, setVideoAvailable] = useState(true);
    let [audioAvailable, setAudioAvailable] = useState(true);
    let [video, setVideo] = useState(true);
    let [audio, setAudio] = useState(true);
    let [screen, setScreen] = useState(false);
    let [showModal, setModal] = useState(false);
    let [screenAvailable, setScreenAvailable] = useState(false);
    let [messages, setMessages] = useState([]);
    let [message, setMessage] = useState("");
    let [newMessages, setNewMessages] = useState(0);
    let [askForUsername, setAskForUsername] = useState(true);
    let [username, setUsername] = useState("");
    let [videos, setVideos] = useState([]);

    useEffect(() => {
        const getInitialPermissions = async () => {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
                window.localStream = stream;
                if (localVideoref.current) localVideoref.current.srcObject = stream;
                setVideoAvailable(true);
                setAudioAvailable(true);
                if (navigator.mediaDevices.getDisplayMedia) setScreenAvailable(true);
            } catch (e) { console.log("Permissions Error:", e); }
        };
        getInitialPermissions();
    }, []);

    let gotMessageFromServer = (fromId, message) => {
        var signal = JSON.parse(message);
        if (fromId !== socketIdRef.current) {
            if (signal.sdp) {
                connections[fromId].setRemoteDescription(new RTCSessionDescription(signal.sdp)).then(() => {
                    if (signal.sdp.type === 'offer') {
                        connections[fromId].createAnswer().then((description) => {
                            connections[fromId].setLocalDescription(description).then(() => {
                                socketRef.current.emit('signal', fromId, JSON.stringify({ 'sdp': connections[fromId].localDescription }));
                            });
                        });
                    }
                });
            }
            if (signal.ice) {
                connections[fromId].addIceCandidate(new RTCIceCandidate(signal.ice)).catch(e => console.log(e));
            }
        }
    };

    let connectToSocketServer = () => {
        socketRef.current = io.connect(server_url, { secure: false });
        socketRef.current.on('signal', gotMessageFromServer);
        socketRef.current.on('connect', () => {
            socketRef.current.emit('join-call', window.location.href);
            socketIdRef.current = socketRef.current.id;

            socketRef.current.on('chat-message', (data, sender, idSender) => {
                setMessages((prev) => [...prev, { sender, data }]);
                if (idSender !== socketIdRef.current) setNewMessages((p) => p + 1);
            });

            socketRef.current.on('user-left', (id) => {
                setVideos((prev) => prev.filter((v) => v.socketId !== id));
                if (connections[id]) {
                    connections[id].close();
                    delete connections[id];
                }
            });

            socketRef.current.on('user-joined', (id, clients) => {
                clients.forEach((socketListId) => {
                    if (!connections[socketListId]) {
                        connections[socketListId] = new RTCPeerConnection(peerConfigConnections);
                        
                        connections[socketListId].onicecandidate = (event) => {
                            if (event.candidate) {
                                socketRef.current.emit('signal', socketListId, JSON.stringify({ 'ice': event.candidate }));
                            }
                        };

                        connections[socketListId].onaddstream = (event) => {
                            setVideos((prev) => {
                                const check = prev.find(v => v.socketId === socketListId);
                                if (check) return prev;
                                return [...prev, { socketId: socketListId, stream: event.stream }];
                            });
                        };

                        if (window.localStream) {
                            connections[socketListId].addStream(window.localStream);
                        }
                    }
                });

                if (id === socketIdRef.current) {
                    for (let id2 in connections) {
                        if (id2 === socketIdRef.current) continue;
                        connections[id2].createOffer().then((description) => {
                            connections[id2].setLocalDescription(description).then(() => {
                                socketRef.current.emit('signal', id2, JSON.stringify({ 'sdp': connections[id2].localDescription }));
                            });
                        });
                    }
                }
            });
        });
    };

    const handleScreen = async () => {
        try {
            const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
            setScreen(true);
            localVideoref.current.srcObject = screenStream;
            let videoTrack = screenStream.getVideoTracks()[0];
            
            for (let id in connections) {
                const sender = connections[id].getSenders().find(s => s.track.kind === 'video');
                sender.replaceTrack(videoTrack);
            }

            videoTrack.onended = () => {
                setScreen(false);
                localVideoref.current.srcObject = window.localStream;
                for (let id in connections) {
                    const sender = connections[id].getSenders().find(s => s.track.kind === 'video');
                    sender.replaceTrack(window.localStream.getVideoTracks()[0]);
                }
            };
        } catch (e) { console.log(e); }
    };

    return (
        <div style={{ backgroundColor: "#202124", minHeight: "100vh", color: "white" }}>
            {askForUsername ? (
                <div style={{ padding: "50px", textAlign: "center" }}>
                    <h2>Join Meeting</h2>
                    <TextField 
                        style={{ backgroundColor: "white", borderRadius: "5px" }} 
                        label="Username" 
                        value={username} 
                        onChange={e => setUsername(e.target.value)} 
                    />
                    <Button 
                        variant="contained" 
                        style={{ marginLeft: "10px", height: "55px" }} 
                        onClick={() => { setAskForUsername(false); connectToSocketServer(); }}
                    >
                        Join Now
                    </Button>
                    <div style={{ marginTop: "20px" }}>
                        <video ref={localVideoref} autoPlay muted style={{ width: "400px", borderRadius: "10px", border: "2px solid #5f6368" }}></video>
                    </div>
                </div>
            ) : (
                <div className={styles.meetVideoContainer}>
                    {/* Chat Modal */}
                    {showModal && (
                        <div className={styles.chatRoom} style={{ background: "white", color: "black", padding: "10px", width: "300px", position: "fixed", right: 0, top: 0, height: "100vh", zIndex: 100 }}>
                            <h3>Meeting Chat</h3>
                            <div style={{ height: "80vh", overflowY: "auto" }}>
                                {messages.map((m, i) => <div key={i}><b>{m.sender}</b>: {m.data}</div>)}
                            </div>
                            <TextField fullWidth value={message} onChange={e => setMessage(e.target.value)} placeholder="Type message..." />
                            <Button onClick={() => { socketRef.current.emit('chat-message', message, username); setMessage(""); }}>Send</Button>
                        </div>
                    )}

                    {/* Controls */}
                    <div className={styles.buttonContainers} style={{ position: "fixed", bottom: "20px", left: "50%", transform: "translateX(-50%)", display: "flex", gap: "10px", zIndex: 10 }}>
                        <IconButton onClick={() => setVideo(!video)} style={{ background: video ? "#3c4043" : "#ea4335", color: "white" }}>{video ? <VideocamIcon /> : <VideocamOffIcon />}</IconButton>
                        <IconButton onClick={() => { window.location.href = "/" }} style={{ background: "#ea4335", color: "white" }}><CallEndIcon /></IconButton>
                        <IconButton onClick={() => setAudio(!audio)} style={{ background: audio ? "#3c4043" : "#ea4335", color: "white" }}>{audio ? <MicIcon /> : <MicOffIcon />}</IconButton>
                        {screenAvailable && <IconButton onClick={handleScreen} style={{ background: screen ? "#8ab4f8" : "#3c4043", color: "white" }}><ScreenShareIcon /></IconButton>}
                        <Badge badgeContent={newMessages} color="error"><IconButton onClick={() => { setModal(!showModal); setNewMessages(0); }} style={{ background: "#3c4043", color: "white" }}><ChatIcon /></IconButton></Badge>
                    </div>

                    {/* Video Grid */}
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", padding: "20px" }}>
                        <video ref={localVideoref} autoPlay muted style={{ width: "300px", margin: "10px", borderRadius: "10px", border: "2px solid #8ab4f8" }}></video>
                        {videos.map((v) => (
                            <div key={v.socketId}>
                                <video 
                                    style={{ width: "300px", margin: "10px", borderRadius: "10px", border: "2px solid white" }}
                                    ref={ref => { if (ref && v.stream) ref.srcObject = v.stream; }}
                                    autoPlay 
                                />
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
// import React, { useEffect, useRef, useState } from 'react'
// import io from "socket.io-client";
// import { Badge, IconButton, TextField, Button } from '@mui/material';
// import VideocamIcon from '@mui/icons-material/Videocam';
// import VideocamOffIcon from '@mui/icons-material/VideocamOff'
// import styles from "../styles/videoComponent.module.css";
// import CallEndIcon from '@mui/icons-material/CallEnd'
// import MicIcon from '@mui/icons-material/Mic'
// import MicOffIcon from '@mui/icons-material/MicOff'
// import ScreenShareIcon from '@mui/icons-material/ScreenShare';
// import StopScreenShareIcon from '@mui/icons-material/StopScreenShare'
// import ChatIcon from '@mui/icons-material/Chat'
// import server from '../environment';

// const server_url = server;
// var connections = {};
// const peerConfigConnections = {
//     "iceServers": [{ "urls": "stun:stun.l.google.com:19302" }]
// }

// export default function VideoMeetComponent() {
//     var socketRef = useRef();
//     let socketIdRef = useRef();
//     let localVideoref = useRef();
//     let [videoAvailable, setVideoAvailable] = useState(true);
//     let [audioAvailable, setAudioAvailable] = useState(true);
//     let [video, setVideo] = useState([]);
//     let [audio, setAudio] = useState();
//     let [screen, setScreen] = useState();
//     let [showModal, setModal] = useState(true);
//     let [screenAvailable, setScreenAvailable] = useState();
//     let [messages, setMessages] = useState([])
//     let [message, setMessage] = useState("");
//     let [newMessages, setNewMessages] = useState(0);
//     let [askForUsername, setAskForUsername] = useState(true);
//     let [username, setUsername] = useState("");
//     const videoRef = useRef([])
//     let [videos, setVideos] = useState([])

//     useEffect(() => {
//         getPermissions();
//     }, [])

//     const getPermissions = async () => {
//         try {
//             const videoPermission = await navigator.mediaDevices.getUserMedia({ video: true });
//             if (videoPermission) {
//                 setVideoAvailable(true);
//             }
//             const audioPermission = await navigator.mediaDevices.getUserMedia({ audio: true });
//             if (audioPermission) {
//                 setAudioAvailable(true);
//             }
//             if (navigator.mediaDevices.getDisplayMedia) {
//                 setScreenAvailable(true);
//             }
//             if (videoPermission || audioPermission) {
//                 const userMediaStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
//                 if (userMediaStream) {
//                     window.localStream = userMediaStream;
//                     if (localVideoref.current) {
//                         localVideoref.current.srcObject = userMediaStream;
//                     }
//                 }
//             }
//         } catch (error) { console.log(error); }
//     };

//     useEffect(() => {
//         if (video !== undefined && audio !== undefined) {
//             getUserMedia();
//         }
//     }, [video, audio])

//     let getMedia = () => {
//         setVideo(videoAvailable);
//         setAudio(audioAvailable);
//         connectToSocketServer();
//     }

//     let getUserMediaSuccess = (stream) => {
//         try {
//             window.localStream.getTracks().forEach(track => track.stop())
//         } catch (e) { console.log(e) }

//         window.localStream = stream
//         localVideoref.current.srcObject = stream

//         for (let id in connections) {
//             if (id === socketIdRef.current) continue
//             connections[id].addStream(window.localStream)
//             connections[id].createOffer().then((description) => {
//                 connections[id].setLocalDescription(description)
//                     .then(() => {
//                         socketRef.current.emit('signal', id, JSON.stringify({ 'sdp': connections[id].localDescription }))
//                     })
//             })
//         }
//     }

//     let getUserMedia = () => {
//         if ((video && videoAvailable) || (audio && audioAvailable)) {
//             navigator.mediaDevices.getUserMedia({ video: video, audio: audio })
//                 .then(getUserMediaSuccess)
//                 .catch((e) => console.log(e))
//         }
//     }

//     let gotMessageFromServer = (fromId, message) => {
//         var signal = JSON.parse(message)
//         if (fromId !== socketIdRef.current) {
//             if (signal.sdp) {
//                 connections[fromId].setRemoteDescription(new RTCSessionDescription(signal.sdp)).then(() => {
//                     if (signal.sdp.type === 'offer') {
//                         connections[fromId].createAnswer().then((description) => {
//                             connections[fromId].setLocalDescription(description).then(() => {
//                                 socketRef.current.emit('signal', fromId, JSON.stringify({ 'sdp': connections[fromId].localDescription }))
//                             }).catch(e => console.log(e))
//                         }).catch(e => console.log(e))
//                     }
//                 }).catch(e => console.log(e))
//             }
//             if (signal.ice) {
//                 connections[fromId].addIceCandidate(new RTCIceCandidate(signal.ice)).catch(e => console.log(e))
//             }
//         }
//     }

//     let connectToSocketServer = () => {
//         socketRef.current = io.connect(server_url, { secure: false })
//         socketRef.current.on('signal', gotMessageFromServer)
//         socketRef.current.on('connect', () => {
//             socketRef.current.emit('join-call', window.location.href)
//             socketIdRef.current = socketRef.current.id
//             socketRef.current.on('chat-message', addMessage)
//             socketRef.current.on('user-left', (id) => {
//                 setVideos((videos) => videos.filter((video) => video.socketId !== id))
//             })
//             socketRef.current.on('user-joined', (id, clients) => {
//                 clients.forEach((socketListId) => {
//                     if (!connections[socketListId]) {
//                         connections[socketListId] = new RTCPeerConnection(peerConfigConnections)
//                         connections[socketListId].onicecandidate = (event) => {
//                             if (event.candidate != null) {
//                                 socketRef.current.emit('signal', socketListId, JSON.stringify({ 'ice': event.candidate }))
//                             }
//                         }
//                         connections[socketListId].onaddstream = (event) => {
//                             setVideos(prevVideos => {
//                                 const videoExists = prevVideos.find(v => v.socketId === socketListId);
//                                 if (videoExists) {
//                                     return prevVideos.map(v => v.socketId === socketListId ? { ...v, stream: event.stream } : v);
//                                 } else {
//                                     return [...prevVideos, { socketId: socketListId, stream: event.stream }];
//                                 }
//                             });
//                         };
//                         if (window.localStream) {
//                             connections[socketListId].addStream(window.localStream)
//                         }
//                     }
//                 })

//                 if (id === socketIdRef.current) {
//                     for (let id2 in connections) {
//                         if (id2 === socketIdRef.current) continue
//                         connections[id2].createOffer().then((description) => {
//                             connections[id2].setLocalDescription(description)
//                                 .then(() => {
//                                     socketRef.current.emit('signal', id2, JSON.stringify({ 'sdp': connections[id2].localDescription }))
//                                 })
//                         })
//                     }
//                 }
//             })
//         })
//     }

//     let handleVideo = () => setVideo(!video);
//     let handleAudio = () => setAudio(!audio);
//     let handleEndCall = () => {
//         try {
//             localVideoref.current.srcObject.getTracks().forEach(track => track.stop())
//         } catch (e) { }
//         window.location.href = "/"
//     }
//     const addMessage = (data, sender, socketIdSender) => {
//         setMessages((prevMessages) => [...prevMessages, { sender: sender, data: data }]);
//         if (socketIdSender !== socketIdRef.current) {
//             setNewMessages((prev) => prev + 1);
//         }
//     };
//     let sendMessage = () => {
//         socketRef.current.emit('chat-message', message, username)
//         setMessage("");
//     }
//     let connect = () => {
//         setAskForUsername(false);
//         getMedia();
//     }

//     return (
//         <div>
//             {askForUsername ? (
//                 <div>
//                     <h2>Enter into Lobby </h2>
//                     <TextField label="Username" value={username} onChange={e => setUsername(e.target.value)} variant="outlined" />
//                     <Button variant="contained" onClick={connect}>Connect</Button>
//                     <div><video ref={localVideoref} autoPlay muted style={{width: "300px"}}></video></div>
//                 </div>
//             ) : (
//                 <div className={styles.meetVideoContainer}>
//                     {showModal && (
//                         <div className={styles.chatRoom}>
//                             <div className={styles.chatContainer}>
//                                 <h1>Chat</h1>
//                                 <div className={styles.chattingDisplay}>
//                                     {messages.map((item, index) => (
//                                         <div style={{ marginBottom: "20px" }} key={index}>
//                                             <p style={{ fontWeight: "bold" }}>{item.sender}</p>
//                                             <p>{item.data}</p>
//                                         </div>
//                                     ))}
//                                 </div>
//                                 <div className={styles.chattingArea}>
//                                     <TextField value={message} onChange={(e) => setMessage(e.target.value)} label="Enter Your chat" variant="outlined" />
//                                     <Button variant='contained' onClick={sendMessage}>Send</Button>
//                                 </div>
//                             </div>
//                         </div>
//                     )}
//                     <div className={styles.buttonContainers}>
//                         <IconButton onClick={handleVideo} style={{ color: "white" }}>{video ? <VideocamIcon /> : <VideocamOffIcon />}</IconButton>
//                         <IconButton onClick={handleEndCall} style={{ color: "red" }}><CallEndIcon /></IconButton>
//                         <IconButton onClick={handleAudio} style={{ color: "white" }}>{audio ? <MicIcon /> : <MicOffIcon />}</IconButton>
//                         <Badge badgeContent={newMessages} color='secondary'>
//                             <IconButton onClick={() => setModal(!showModal)} style={{ color: "white" }}><ChatIcon /></IconButton>
//                         </Badge>
//                     </div>
//                     <video className={styles.meetUserVideo} ref={localVideoref} autoPlay muted></video>
//                     <div className={styles.conferenceView}>
//                         {videos.map((video) => (
//                             <div key={video.socketId}>
//                                 <video
//                                     style={{width: "300px", border: "1px solid white"}}
//                                     ref={ref => { if (ref && video.stream) ref.srcObject = video.stream; }}
//                                     autoPlay
//                                 />
//                             </div>
//                         ))}
//                     </div>
//                 </div>
//             )}
//         </div>
//     )
// }


